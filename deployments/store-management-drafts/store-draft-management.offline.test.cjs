const assert=require('node:assert/strict');
const {test}=require('node:test');
const {HttpsError}=require('firebase-functions/v2/https');
const {extractStoreIds,authorizeRequest,draftWrite}=require('./management/firebase/functions/prod-store-boundary');
const {createStoreManagement}=require('./management/firebase/functions/store-management');
test('store write boundary denies unauthorized callers and premature activation, financial enablement and deletion',async()=>{
  let calls=0;
  const handler=authorizeRequest({verifyIdToken:async (token,revoked)=>{assert.equal(revoked,true);if(token!=='valid')throw Error();return {uid:'owner'};}},draftWrite({write:async ()=>{calls++;return true;}}));
  const req=(action,patch={},token='valid')=>({auth:{uid:'owner'},rawRequest:{headers:{authorization:'Bearer '+token}},data:{action,patch}});
  await assert.rejects(()=>handler(req('CREATE',{},'revoked')),e=>e.code==='unauthenticated');
  for(const action of ['REACTIVATE','DEACTIVATE','DELETE']) await assert.rejects(()=>handler(req(action)),e=>e.code==='failed-precondition');
  await assert.rejects(()=>handler(req('UPDATE',{onlineEnabled:true})),e=>e.code==='failed-precondition');
  assert.equal(calls,0);
  await handler(req('CREATE'));assert.equal(calls,1);
  assert.deepEqual(extractStoreIds({lojaIds:['a'],lojaId:'a'}),['a']);
  assert.throws(()=>extractStoreIds({lojaIds:['a'],lojaId:'b'}),e=>e.code==='permission-denied');
});
test('original store transaction creates only a closed draft and rechecks authority; existing active store cannot be edited',async()=>{
  const docs=new Map(),writes=[],reads=[];
  docs.set('users/owner',{role:'dono',ativo:true});
  const snap=path=>({id:path.split('/').at(-1),exists:docs.has(path),data:()=>docs.get(path),get:key=>docs.get(path)?.[key]});
  const db={doc:path=>({path,id:path.split('/').at(-1),get:async()=>snap(path)}),
    runTransaction:async fn=>fn({get:async ref=>{reads.push(ref.path);return snap(ref.path);},set:(ref,v)=>{writes.push([ref.path,v]);},create:(ref,v)=>{writes.push([ref.path,v]);}})};
  const service=createStoreManagement({db,admin:{firestore:{FieldValue:{serverTimestamp:()=>0,arrayUnion:id=>id}}},HttpsError,
    assertActiveUser:async (uid,tx)=>{if(tx)return (await tx.get(db.doc('users/'+uid))).data();return docs.get('users/'+uid);},normalizeRole:r=>r,extractStoreIds,getAvailability:()=> 'CONFIG_UNAVAILABLE'});
  const req={auth:{uid:'owner'},data:{action:'CREATE',requestId:'fixture-request-1234',storeId:'fixture-draft',patch:{nome:'Fixture',publicSlug:'cardapio-fixture'}}};
  const result=await service.write(req);
  assert.equal(result.storeId,'fixture-draft');
  assert.equal(writes.find(([p])=>p==='lojas/fixture-draft')[1].status,'DRAFT');
  assert.equal(writes.find(([p])=>p==='lojas/fixture-draft')[1].ativo,false);
  assert.equal(writes.find(([p])=>p==='lojas/fixture-draft/configuracoes/config')[1].manualOverride.mode,'force_closed');
  assert.equal(writes.find(([p])=>p==='lojas/fixture-draft/configuracoes/storefront')[1].onlinePayment.enabled,false);
  assert.ok(reads.includes('users/owner') && reads.includes('customProfiles/owner'));
  docs.set('lojas/fixture-active',{nome:'Fixture',storeConfigVersion:1,managementSchemaVersion:1,status:'ACTIVE',ativo:true,wasActivated:true,managementRevision:1});
  const before=writes.length;
  await assert.rejects(()=>service.write({auth:{uid:'owner'},data:{action:'UPDATE',requestId:'fixture-request-5678',storeId:'fixture-active',expectedRevision:1,patch:{nome:'Changed'}}}),e=>e.code==='failed-precondition');
  assert.equal(writes.length,before);
});
