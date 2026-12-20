const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('versioned drafts are excluded from both legacy order transactions and catalog, legacy stores retain admission',async()=>{
  const src=fs.readFileSync(require('node:path').join(__dirname,'api/firebase/functions/index.js'),'utf8');
  const routes=new Map();let store={},configRead=0,catalogRead=0;
  const stop=Object.assign(Error('legacy admitted to existing schedule check'),{httpStatus:418});
  const storeRef={get:async()=>({data:()=>store})};
  const configRef={};
  const range=(start,end)=>{const a=src.indexOf(start);const b=src.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return src.slice(a,b);};
  const ctx={
    app:{get:(name,fn)=>routes.set('GET '+name,fn),post:(name,fn)=>routes.set('POST '+name,fn)},
    requireStoreId:()=> 'fixture',
    getStoreRef:()=>storeRef,getStoreConfigDoc:()=>configRef,
    createHttpError:(httpStatus,message,code)=>Object.assign(Error(message),{httpStatus,code}),
    db:{runTransaction:async fn=>fn({get:async ref=>{if(ref===storeRef)return {data:()=>store};assert.equal(ref,configRef);configRead++;throw stop;}}),
      collection:()=>({doc:()=>({collection:()=>({where:()=>({get:async()=>{catalogRead++;return {docs:[{id:'fixture',data:()=>({status:'Ativo'})}]};}})})})})},
    logger:{error:()=>{}},
  };
  vm.runInNewContext(range('const isLegacySalesStore =','// Rota para buscar cliente por telefone')+
    range('app.post("/pedidos"','app.post("/frete/calcular"'),ctx);
  const body={itens:[{id:'fixture',quantity:1}],cliente:{nome:'Fixture',telefone:'62000000000'}};
  async function invoke(method,path){let status;const res={status(n){status=n;return this;},json(){return this;},send(){return this;}};await routes.get(method+' '+path)({body},res);return status;}
  store={storeConfigVersion:1,status:'DRAFT',ativo:false};
  assert.equal(await invoke('GET','/produtos'),403);
  assert.equal(await invoke('POST','/pedidos'),403);
  assert.equal(await invoke('POST','/checkout/confirmar'),403);
  assert.equal(catalogRead,0);assert.equal(configRead,0);
  store={nome:'Legacy fixture'};
  assert.equal(await invoke('GET','/produtos'),200);
  assert.equal(await invoke('POST','/pedidos'),418);
  assert.equal(await invoke('POST','/checkout/confirmar'),418);
  assert.equal(catalogRead,1);assert.equal(configRead,2);
});
