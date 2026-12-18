const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const path=require('node:path');

test('legacy address replay preserves canonical IDs, other addresses and checkout response', async()=>{
 const file=path.join(__dirname,'firebase/functions/index.js');
 const text=fs.readFileSync(file,'utf8');
 const start=text.indexOf('exports.addClientAddress ='),end=text.indexOf('const getSaoPauloPointNow',start);
 assert.ok(start>=0&&end>start);
 const original={enderecoCompleto:'Rua fixture',nickname:'Casa',referencia:'',complemento:'',semNumero:false,isDefault:true,localizacaoFrequente:false,criadoEm:'2000-01-01T00:00:00.000Z',lat:-16,lng:-49};
 const unrelated={id:'untouched',enderecoCompleto:'Outra rua fixture'};
 const customer={enderecos:[unrelated],lojasVisitadas:[],lojaId:'fixture-store'};
 let writes=0,retries=0,beforeCommit=null,revision=0;
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const transform=(...items)=>({items});
 const ref={id:'fixture-client'};
 const snapshot=()=>({exists:true,data:()=>structuredClone(customer)});
 const db={runTransaction:async fn=>{
   for(let attempt=0;attempt<3;attempt++){
     const pre=revision;let mutation;
     await fn({get:async()=>snapshot(),update:(target,value)=>{assert.equal(target,ref);mutation=value;}});
     if(beforeCommit){const action=beforeCommit;beforeCommit=null;action();}
     if(pre!==revision){retries++;continue;}
     assert.ok(mutation);
     for(const [key,value] of Object.entries(mutation)){
       if(value?.items){const existing=customer[key]||[];for(const item of value.items)if(!existing.some(prior=>JSON.stringify(prior)===JSON.stringify(item)))existing.push(structuredClone(item));customer[key]=existing;}
       else customer[key]=value;
     }
     writes++;revision++;return;
   }
   assert.fail('Retries exceeded');
 }};
 const exports={};
 vm.runInNewContext(text.slice(start,end),{exports,db,HttpsError,
   onCall:(_opts,handler)=>handler,LOOKUP_CLIENT_ALLOWED_ORIGINS:[],
   getStoreRef:store=>({get:async()=>({exists:store==='fixture-store'})}),
   getClientsCollection:()=>({doc:id=>{assert.equal(id,'fixture-client');return ref;}}),
   admin:{firestore:{FieldValue:{arrayUnion:transform,serverTimestamp:()=>null}}},
   logger:{error:()=>{}},
 });
 const call=(address,store='fixture-store')=>exports.addClientAddress({data:{clientId:'fixture-client',lojaId:store,address}});
 const first=await call(original);
 assert.equal(first.success,true);assert.equal(first.address.enderecoCompleto,original.enderecoCompleto);
 assert.equal(customer.enderecos.length,2);
 // A concurrent owner-authorized materialization occurs just before the retry.
 beforeCommit=()=>{customer.enderecos[1]={...customer.enderecos[1],id:'canonical',isDefault:false};revision++;};
 const replay=await call(original);
 assert.equal(retries,1);assert.equal(customer.enderecos.length,2);
 assert.equal(customer.enderecos[1].id,'canonical');
 assert.equal(customer.enderecos[1].isDefault,false);
 assert.equal(replay.address.id,undefined); // no private record leaked to legacy request
 const noTimestamp={...original};delete noTimestamp.criadoEm;
 await call(noTimestamp);assert.equal(customer.enderecos.length,2);
 await call({...original,nickname:'Outro',enderecoCompleto:'Nova rua fixture'});assert.equal(customer.enderecos.length,3);
 assert.deepEqual(customer.enderecos[0],unrelated);
 const before=writes;
 await assert.rejects(call(original,'unknown'),{code:'permission-denied'});
 assert.equal(writes,before);
});

