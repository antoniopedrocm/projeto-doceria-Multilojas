const assert = require('node:assert/strict');
const {test} = require('node:test');
const {once} = require('node:events');
const {createDirectoryApp} = require('./firebase/functions/directory-app');
const {bindProdStaffPolicy} = require('./firebase/functions/prod-staff-policy.cjs');
const {isUserActive} = require('./firebase/functions/user-status-core');

test('staff directory ingress requires an unrevoked token on reads and revision-bound edits', async () => {
  const calls = [];
  const app = createDirectoryApp({
    adminAuth:{verifyIdToken:async (token, checkRevoked) => {
      assert.equal(checkRevoked, true);
      if (token !== 'valid') throw Error('revoked');
      return {uid:'staff'};
    }},
    directory:{
      list:async (...args)=>{calls.push(['list',...args]);return {clients:[]};},
      history:async (...args)=>{calls.push(['history',...args]);return {cadastros:[]};},
      editOperationalContact:async (...args)=>{calls.push(['edit',...args]);return {updated:true};},
    },
  });
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/clientes/diretorio';
  const fixture={storeId:'a',targetId:'fixture',revision:'fixture',fields:{nome:'Sintético'}};
  const request=(path,token,method='GET',body)=>fetch(base+path,{method,headers:{
    ...(token?{Authorization:'Bearer '+token}:{}),
    ...(body?{'Content-Type':'application/json'}:{})
  },...(body?{body:JSON.stringify(body)}:{})});
  try {
    assert.equal((await request('?lojaId=a',null)).status,401);
    assert.equal((await request('/historico/x?lojaId=a','revoked','PUT',fixture)).status,401);
    assert.equal(calls.length,0);
    const read=await request('?lojaId=__all__','valid');
    assert.equal(read.status,200);
    assert.equal(read.headers.get('cache-control'),'no-store');
    assert.equal((await request('/historico/x?lojaId=a','valid')).status,200);
    assert.equal((await request('/historico/x?lojaId=a','valid','PUT',fixture)).status,200);
    assert.deepEqual(calls,[['list','staff','__all__',true],['history','staff','a','x'],['edit','staff','a','x',fixture]]);
  } finally {server.close();await once(server,'close');}
});

test('active staff profile is read inside the operational edit transaction', async () => {
  const ref={get:()=>{throw Error('An edit must use transaction scope');}};
  class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
  let active=true;
  const policy=bindProdStaffPolicy({db:{collection:()=>({doc:()=>ref})},HttpsError,isUserActive});
  const tx={get:async target=>{assert.equal(target,ref);return {exists:true,data:()=>({role:'dono',ativo:active})};}};
  assert.equal((await policy.assertActiveUser('staff',tx)).role,'dono');
  active=false;
  await assert.rejects(()=>policy.assertActiveUser('staff',tx),error=>error.code==='permission-denied');
});
