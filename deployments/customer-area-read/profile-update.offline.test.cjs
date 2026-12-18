const assert = require('assert/strict');
const {createHash} = require('crypto');
const Module = require('module');
const path = require('path');
const {test} = require('node:test');

test('customerUpdate protects the canonical owner, phone and address, and rejects preview', async t => {
  const deny = () => { throw Error('network forbidden'); };
  for (const [name, methods] of Object.entries({
    'node:http':['request','get'], 'node:https':['request','get'],
    'node:net':['connect','createConnection'], 'node:tls':['connect'],
    'node:dns':['lookup','resolve'],
  })) for (const method of methods) t.mock.method(require(name), method, deny);
  t.mock.method(globalThis,'fetch',deny);
  const digest = value => createHash('sha256').update(value).digest('hex');
  const data={authOwnerUid:'owner',nome:'Original fixture',telefone:'62999995678',enderecos:[{enderecoCompleto:'Synthetic'}]};
  const records=new Map([
    ['customerAuthIdentities/'+digest('google:google-owner'),{uid:'owner',customerId:'profile'}],
    ['clientes/profile',data],
  ]);
  const snapshot=p=>({exists:records.has(p),id:p.split('/').at(-1),data:()=>records.get(p)});
  const doc=p=>({path:p,get:async()=>snapshot(p)});
  let writes=0;
  const db={
    doc,collection:p=>({doc:id=>doc(p+'/'+id)}),
    getAll:async(...refs)=>refs.map(ref=>snapshot(ref.path)),
    runTransaction:async fn=>fn({get:async ref=>snapshot(ref.path),update:(ref,patch)=>{
      assert.equal(ref.path,'clientes/profile');
      assert.ok(Object.keys(patch).every(key=>['nome','aniversario','atualizadoEm'].includes(key)));
      Object.assign(data,patch);writes++;
    }}),
  };
  const admin={initializeApp(){},firestore:()=>db,auth:()=>({getUser:async uid=>({uid,providerData:[{providerId:'google.com',uid:'google-'+uid}],disabled:uid==='disabled'})})};
  const entry=path.resolve(__dirname,'functions/index.js');
  const load=Module._load;
  t.mock.method(Module,'_load',function(name,parent,...args){
    if(name==='firebase-admin'&&parent?.filename===entry)return admin;
    return load.call(this,name,parent,...args);
  });
  const {customerUpdate}=require(entry);
  assert.ok(customerUpdate.__endpoint.callableTrigger);
  const request=(uid,body)=>({auth:{uid,token:{firebase:{identities:{'google.com':['google-'+uid]}}}},data:body});
  const body={nome:'Updated fixture',telefone:'62999995678',aniversario:'1999-01-01'};
  await assert.rejects(customerUpdate.run({data:body}),{code:'unauthenticated'});
  await assert.rejects(customerUpdate.run(request('unlinked',body)),{code:'failed-precondition'});
  await assert.rejects(customerUpdate.run(request('disabled',body)),{code:'unauthenticated'});
  await assert.rejects(customerUpdate.run({...request('owner',body),rawRequest:{headers:{'x-customer-preview':'x'}}}),{code:'permission-denied'});
  await assert.rejects(customerUpdate.run(request('owner',{...body,telefone:'62999995679'})),{code:'failed-precondition'});
  assert.equal(writes,0);
  const result=await customerUpdate.run(request('owner',body));
  assert.equal(writes,1);
  assert.equal(result.customer.nome,body.nome);
  assert.equal(result.customer.telefone,'62999995678');
  assert.equal(data.enderecos[0].enderecoCompleto,'Synthetic');
});

