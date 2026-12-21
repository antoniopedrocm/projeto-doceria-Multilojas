const assert=require('node:assert/strict');
const {test}=require('node:test');
const Module=require('node:module');
const path=require('node:path');

test('production payment portal is owner-scoped, revocation-aware and cannot enable sales', async t=>{
  const nope=()=>{throw Error('network forbidden');};
  for(const [name,methods] of Object.entries({'node:http':['request','get'],'node:https':['request','get'],'node:net':['connect','createConnection'],'node:tls':['connect'],'node:dns':['lookup','resolve']}))
    for(const method of methods)t.mock.method(require(name),method,nope);
  t.mock.method(globalThis,'fetch',nope);
  const matriz='ana-guimaraes-matriz',garavelo='ana-guimaraes-garavelo';
  const state=new Map([
    ['users/owner',{role:'dono',ativo:true,lojaIds:[matriz]}],
    ['users/alias',{role:'admin',ativo:true}],
    ['users/manager',{role:'gerente',ativo:true}],
    ['users/inactive',{role:'dono',ativo:true,authDisabled:true}],
    ['lojas/'+matriz,{nome:'Fixture A'}],['lojas/'+garavelo,{nome:'Fixture B'}],
  ]);
  const writes=[];
  const doc=p=>({path:p});
  const db={
    projectId:'ana-guimaraes',doc,
    collection:p=>({doc:id=>doc(p+'/'+(id||'new')),where:()=>({orderBy:()=>({limit:()=>({query:true})})})}),
    runTransaction:async handler=>handler({
      get:async ref=>ref.query?{docs:[]}:{exists:state.has(ref.path),data:()=>state.get(ref.path)},
      set:(ref,data)=>{writes.push(ref.path);state.set(ref.path,{...state.get(ref.path),...data});},
      create:(ref,data)=>{writes.push(ref.path);state.set(ref.path,data);},
    }),
  };
  let checkedRevocation=false;
  const admin={initializeApp(){},firestore:()=>db,auth:()=>({
    getUser:async uid=>({uid,disabled:false}),
    verifyIdToken:async (token,revoked)=>{assert.equal(revoked,true);checkedRevocation=true;if(token==='bad')throw Error('revoked');return{uid:token};}
  })};
  const entry=path.resolve(__dirname,'functions/index.js'),load=Module._load;
  t.mock.method(Module,'_load',function(name,parent,...args){if(name==='firebase-admin'&&parent?.filename===entry)return admin;return load.call(this,name,parent,...args);});
  const fn=require(entry);
  assert.deepEqual(Object.keys(fn).sort(),['paymentCredentialActivate','paymentCredentialRenew','paymentCredentialSave','paymentSettingsGet','paymentSettingsSave']);
  const req=(uid,body,token=uid)=>({auth:{uid},rawRequest:{headers:{authorization:'Bearer '+token}},data:{storeId:matriz,...body}});
  for(const action of Object.values(fn)) await assert.rejects(action.run({data:{}}),{code:'unauthenticated'});
  await assert.rejects(fn.paymentSettingsGet.run(req('owner',{},'bad')),{code:'unauthenticated'});
  await assert.rejects(fn.paymentSettingsGet.run(req('alias',{})),{code:'permission-denied'});
  await assert.rejects(fn.paymentSettingsGet.run(req('manager',{})),{code:'permission-denied'});
  await assert.rejects(fn.paymentSettingsGet.run(req('inactive',{})),{code:'permission-denied'});
  await assert.rejects(fn.paymentSettingsGet.run(req('owner',{storeId:garavelo})),{code:'permission-denied'});
  const result=await fn.paymentSettingsGet.run(req('owner',{}));
  assert.equal(result.config.enabled,false);assert.equal(result.credential.available,false);assert.equal(checkedRevocation,true);
  const config={enabled:false,handle:'ana_guimares',sendCustomerData:true,sendDeliveryAddress:true,card1xFeePayer:'STORE'};
  for(const delta of [{enabled:true},{handle:'wrong'},{card1xFeePayer:'CUSTOMER'}])
    await assert.rejects(fn.paymentSettingsSave.run(req('owner',{config:{...config,...delta},expectedVersion:0,expectedHandle:''})),{code:'failed-precondition'});
  const candidate={handle:'ana_guimares',apiKey:'inchk_fixture-not-real',requestId:'offline-request-001',expectedVersion:0,expectedHandle:'',confirmPolicy:true,confirmValidationLinks:true};
  await assert.rejects(fn.paymentCredentialSave.run(req('owner',candidate)),{code:'failed-precondition'});
  assert.equal(writes.length,0);
  const saved=await fn.paymentSettingsSave.run(req('owner',{config,expectedVersion:0,expectedHandle:''}));
  assert.equal(saved.version,1);
  assert.deepEqual(writes,['lojas/'+matriz+'/configuracoesInternas/infinitepay','auditLogs/new']);
  assert.equal(state.get(writes[0]).enabled,false);
});

