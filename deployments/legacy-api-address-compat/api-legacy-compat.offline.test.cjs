const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const {safeLegacyAddressRemoval}=require('./legacy-address-list-guard.cjs');

test('legacy API candidate protects a concurrent address edit and canonical identity', async()=>{
 const source=fs.readFileSync(process.env.DOCERIA_API_LEGACY_CANDIDATE,'utf8');
 const range=(first,last)=>{
   const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
   assert.ok(a>=0&&b>a);return source.slice(a,b);
 };
 const routes=new Map();
 const a={id:'a',enderecoCompleto:'Rua A fixture'},b={id:'b',enderecoCompleto:'Rua B fixture',complemento:'novo'},c={id:'c',enderecoCompleto:'Rua C fixture sem mutação'};
 const stale={...b,complemento:'antigo'};
 const profile={nome:'Fixture',telefone:'62999995678',authOwnerUid:'owner',identityRegistryVersion:1,enderecos:[a,b,c],lojaId:'a',lojasVisitadas:['a']};
 let writes=0;
 const doc={id:'person',get:async()=>({exists:true,id:'person',data:()=>structuredClone(profile)})};
 const db={
   collection:()=>({doc:()=>doc}),
   runTransaction:async fn=>fn({
     get:()=>doc.get(),
     set:(ref,patch)=>{
       assert.equal(ref,doc);writes++;
       for(const [key,value] of Object.entries(patch)){
          if(value?.union)profile[key]=[...new Set([...(profile[key]||[]),...value.union])];
          else if(value?.increment!==undefined)profile[key]=(profile[key]||0)+value.increment;
          else profile[key]=structuredClone(value);
       }
     },
   }),
 };
 const register=method=>(name,handler)=>routes.set(method+' '+name,handler);
 const context={
   db, safeLegacyAddressRemoval,
   app:{get:register('GET'),post:register('POST'),put:register('PUT')},
   requireStoreId:()=> 'b',
   findClientByPhone:async()=>({id:'person',data:{nome:'Nome velho',authOwnerUid:'owner',enderecos:[a,stale],lojaId:'a'}}),
   admin:{firestore:{FieldValue:{serverTimestamp:()=>0,arrayUnion:(...union)=>({union}),increment:increment=>({increment})}}},
   logger:{error:()=>{}},
   createHttpError:(httpStatus,message,code)=>Object.assign(Error(message),{httpStatus,code}),
 };
 vm.runInNewContext([
   "const getClientsCollection=()=>db.collection('clientes');",
   range('const sanitizeClientPayload =','const findClientByPhone ='),
   range('const upsertClientDocument =','// Rota para buscar todos os produtos ativos'),
   range('app.get("/clientes/buscar"','const quoteOrderFreight'),
 ].join('\n'),context);
 async function invoke(method,url,body={}){
   let status,output;
   const response={status(n){status=n;return this;},json(v){output=v;return this;},send(v){output=v;return this;}};
   await routes.get(method+' '+url)({params:{id:'person'},query:{telefone:'62999995678'},body},response);
   return{status,output};
 }
 const lookup=await invoke('GET','/clientes/buscar');
 assert.equal(lookup.status,200);
 assert.deepEqual(profile.enderecos,[a,b,c]);
 assert.equal(profile.nome,'Fixture'); // stale lookup did not rewrite current data
 const registration=await invoke('POST','/clientes',{nome:'Updated fixture',telefone:'62999995678',enderecos:[],authOwnerUid:'untrusted',identityRegistryVersion:9});
 assert.equal(registration.status,200);assert.deepEqual(profile.enderecos,[a,b,c]);
 assert.equal(profile.authOwnerUid,'owner');assert.equal(profile.identityRegistryVersion,1);
 const before=writes;
 const conflict=await invoke('PUT','/clientes/:id',{enderecos:[stale]});
 assert.equal(conflict.status,409);assert.equal(writes,before);
 assert.deepEqual(profile.enderecos,[a,b,c]);
 const deletion=await invoke('PUT','/clientes/:id',{enderecos:[b,c]});
 assert.equal(deletion.status,200);assert.deepEqual(profile.enderecos,[b,c]);
});

