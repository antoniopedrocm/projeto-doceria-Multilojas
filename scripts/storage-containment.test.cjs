const assert = require('node:assert/strict');
const {test, after} = require('node:test');
const {createRequire} = require('node:module');
const path = require('node:path');

const projectId = 'demo-storage-containment';
for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST', 'FUNCTIONS_EMULATOR_HOST']) {
  assert.match(process.env[name] || '', /^127\.0\.0\.1:\d+$/, name);
}
assert.equal(process.env.GCLOUD_PROJECT, projectId);

const web = createRequire(path.resolve('crm/package.json'));
const server = createRequire(path.resolve('functions-storage-containment/package.json'));
const {initializeApp, deleteApp} = web('firebase/app');
const {getAuth, connectAuthEmulator, signInWithEmailAndPassword} = web('firebase/auth');
const {getFirestore, connectFirestoreEmulator, setDoc, doc, getDocFromServer} = web('firebase/firestore');
const {getStorage, connectStorageEmulator, ref, getMetadata, uploadBytes, listAll} = web('firebase/storage');
const {getFunctions, connectFunctionsEmulator, httpsCallable} = web('firebase/functions');
const adminApp = server('firebase-admin/app');
const bucketName = projectId + '.appspot.com';
const admin = adminApp.initializeApp({projectId, storageBucket: bucketName});
const db = server('firebase-admin/firestore').getFirestore(admin);
const auth = server('firebase-admin/auth').getAuth(admin);
const bucket = server('firebase-admin/storage').getStorage(admin).bucket();
const apps = [];
const password = 'Synthetic-auth-only-1234!';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU2sAAAAASUVORK5CYII=', 'base64');

function session(name) {
  const app = initializeApp({projectId, apiKey: 'demo-key', storageBucket: bucketName}, name);
  apps.push(app);
  const clientAuth = getAuth(app);
  connectAuthEmulator(clientAuth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, {disableWarnings: true});
  const firestore = getFirestore(app);
  connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
  const storage = getStorage(app);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  const functions = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  return {clientAuth, firestore, storage, upload: httpsCallable(functions, 'uploadProductImage')};
}

async function staff(name, data) {
  const email = name + '@fixture.example';
  const user = await auth.createUser({email, password});
  await db.doc('users/' + user.uid).set(data);
  const client = session(name);
  await signInWithEmailAndPassword(client.clientAuth, email, password);
  return {...client, uid: user.uid};
}
const request = storeId => ({storeId, contentType: 'image/png', data: png.toString('base64')});
const forbidden = {code: 'storage/unauthorized'};

async function assertUploadDenied(client, storeId) {
  const [before] = await bucket.getFiles();
  await assert.rejects(client.upload(request(storeId)), {code: 'functions/permission-denied'});
  const [after] = await bucket.getFiles();
  assert.deepEqual(after.map(file => file.name).sort(), before.map(file => file.name).sort());
}

after(async () => {
  await Promise.all(apps.map(deleteApp));
  await adminApp.deleteApp(admin);
});

test('upload autenticado publica uma URL utilizável pela escrita PROD de produto e preserva fotos anteriores', async () => {
  await db.doc('lojas/synthetic-matriz').set({nome: 'Matriz sintética'});
  await db.doc('lojas/synthetic-garavelo').set({nome: 'Garavelo sintético'});
  await bucket.file('products/123_legacy.png').save(png, {metadata: {contentType: 'image/png'}});
  await bucket.file('fiscal/private.xml').save('<fixture/>', {metadata: {contentType: 'application/xml'}});
  const owner = await staff('owner', {role: 'dono', ativo: true, lojaIds: ['synthetic-matriz']});
  const guest = session('guest');
  assert.equal((await getMetadata(ref(guest.storage, 'products/123_legacy.png'))).contentType, 'image/png');
  await assert.rejects(getMetadata(ref(guest.storage, 'fiscal/private.xml')), forbidden);
  await assert.rejects(listAll(ref(guest.storage, 'products')), forbidden);
  await assert.rejects(uploadBytes(ref(guest.storage, 'products/234_guest.png'), png, {contentType: 'image/png'}), forbidden);
  await assert.rejects(uploadBytes(ref(owner.storage, 'products/synthetic-matriz/234_direct.png'), png, {contentType: 'image/png'}), forbidden);
  await assert.rejects(guest.upload(request('synthetic-matriz')), {code: 'functions/unauthenticated'});
  const result = await owner.upload(request('synthetic-matriz'));
  const url = new URL(result.data.imageUrl);
  assert.equal(url.hostname, '127.0.0.1');
  assert.match(decodeURIComponent(url.pathname), /\/products\/synthetic-matriz\/\d+_[\w-]+\.png$/);
  const read = await fetch(url);
  assert.equal(read.status, 200);
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), png);
  const product = doc(owner.firestore, 'lojas/synthetic-matriz/produtos/fixture');
  await setDoc(product, {nome: 'Produto sintético', categoria: 'Delivery', status: 'Ativo', preco: 12, imageUrl: url.href});
  assert.equal((await getDocFromServer(product)).data().imageUrl, url.href);
  assert.equal((await getMetadata(ref(guest.storage, 'products/123_legacy.png'))).contentType, 'image/png');
  await assert.rejects(owner.upload(request('synthetic-garavelo')), {code: 'functions/permission-denied'});
});

test('autorização de Produtos respeita a precedência para Dono e Gerente', async t => {
  const storeId = 'synthetic-products';
  const otherStore = 'synthetic-other-products';
  await db.doc('lojas/' + storeId).set({nome: 'Loja sintética'});
  await db.doc('lojas/' + otherStore).set({nome: 'Outra loja sintética'});

  for (const role of ['dono', 'gerente']) {
    await t.test(role, async () => {
      const client = await staff('precedence-' + role, {
        role, ativo: true, lojaIds: [storeId], permissions: {produtos: false},
      });
      const profile = db.doc('users/' + client.uid);
      const custom = db.doc('customProfiles/' + client.uid);

      await assertUploadDenied(client, storeId);
      await custom.set({permissions: {pedidos: true}});
      assert.match((await client.upload(request(storeId))).data.imageUrl, /synthetic-products/);
      await custom.delete();
      await profile.update({permissions: {pedidos: true}});
      assert.match((await client.upload(request(storeId))).data.imageUrl, /synthetic-products/);
      await assertUploadDenied(client, otherStore);
      await profile.update({permissions: {produtos: true}});
      await custom.set({permissions: {produtos: false}});
      await assertUploadDenied(client, storeId);
    });
  }
});

test('autorização de Produtos respeita cargo legado, concessão e revogação', async () => {
  const storeId = 'synthetic-staff-products';
  await db.doc('lojas/' + storeId).set({nome: 'Loja sintética para Staff'});
  const staffClient = await staff('staff-products', {role: 'colaboradora', ativo: true, lojas: [storeId]});
  await assertUploadDenied(staffClient, storeId);
  const profile = db.doc('users/' + staffClient.uid);
  const permissions = db.doc('customProfiles/' + staffClient.uid);
  await profile.update({permissions: {produtos: true}});
  assert.match((await staffClient.upload(request(storeId))).data.imageUrl, /synthetic-staff-products/);
  await permissions.set({permissions: {pedidos: true}});
  await assertUploadDenied(staffClient, storeId);
  await profile.update({permissions: {produtos: false}});
  await permissions.set({permissions: {produtos: true}});
  assert.match((await staffClient.upload(request(storeId))).data.imageUrl, /synthetic-staff-products/);
  await profile.update({permissions: {produtos: true}});
  await permissions.update({'permissions.produtos': false});
  await assertUploadDenied(staffClient, storeId);
});
