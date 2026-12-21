const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');
const api=path.join(__dirname,'api/firebase/functions');
const src=fs.readFileSync(path.join(api,'index.js'),'utf8');
const start=src.indexOf('// Checkout V2: independent offline choice');
const end=src.indexOf('// Rota para calcular frete',start);
const {createCheckoutIdentity,MODES}=require(path.join(api,'checkout-identity'));
function fixture() {
 const docs=new Map(), routes=new Map();let counter=0;
 const ref=p=>({id:p.split('/').at(-1), path:p, collection:n=>collection(p+'/'+n), get:async()=>snapshot(p)});
 const collection=p=>({doc:id=>ref(p+'/'+(id||'auto'+(++counter)))});
 const snapshot=p=>({exists:docs.has(p),data:()=>docs.get(p)});
 const db={collection,runTransaction:async fn=>{let writes=[];const result=await fn({get:async r=>snapshot(r.path),set:(r,v)=>writes.push(()=>docs.set(r.path,v)),update:(r,v)=>writes.push(()=>docs.set(r.path,{...docs.get(r.path),...v}))});for(const write of writes)write();return result;}};
 const store='fixture', product='lojas/fixture/produtos/p';
 docs.set('lojas/fixture',{name:'Test'});docs.set(product,{nome:'Fixture',preco:10,estoque:5});docs.set('clientes/person',{telefone:'62999995678'});
 const hashForPrivacy=v=>crypto.createHash('sha256').update(String(v||'')).digest('hex');
 const context={db,require:()=>({createCheckoutIdentity,MODES}),app:{get:(name,fn)=>routes.set(name,fn),post:(name,fn)=>routes.set(name,fn)},requireStoreId:()=>store, getStoreRef:()=>ref('lojas/fixture'),getStoreConfigDoc:()=>ref('lojas/fixture/config'),isLegacySalesStore:v=>!v?.storeConfigVersion,normalizePhoneNumber:v=>String(v||'').replace(/\D/g,''),getPhoneLookupCandidates:v=>[v],getClientsCollection:()=>collection('clientes'),createHttpError:(httpStatus,message,code)=>Object.assign(Error(message),{httpStatus,code}),hashForPrivacy,enforcePhoneLookupRateLimit:async()=>{},isStoreOpenNow:()=>true,quoteOrderFreight:async()=>({valorFrete:0}),totalWithFreight:(v,f)=>v+f.valorFrete,admin:{firestore:{FieldValue:{serverTimestamp:()=>1}}},assertLegacyCustomer:v=>{if(v?.authOwnerUid)throw Object.assign(Error('Protected'),{httpStatus:403});},logger:{error:()=>{}}};
 vm.runInNewContext(src.slice(start,end),context);async function call(route,body={}){let status=200,output;const res={set(){},status(n){status=n;return this;},json(v){output=v;return this;}};await routes.get(route)({body,ip:'fixture'},res);return{status,output};}
 return {call,docs,product};
}
test('offline V2 issues an order once, replays receipt, rejects mutation and Online Now; legacy mode remains admitted',async()=>{
 const {call,docs,product}=fixture();
 assert.equal((await call('/checkout/config')).output.agreedLater,true);
 const data={cliente:{nome:'Fixture',telefone:'62999995678',id:null,endereco:'Retirar na Loja'},itens:[{produtoId:'p',quantity:1,preco:10}],pagamento:{forma:'A combinar',mode:'AGREED_LATER'},subtotal:10,status:'Pago'};
 assert.equal((await call('/checkout/confirmar',data)).status,400);
 const id=(await call('/checkout/identity',{mode:'guest',phone:data.cliente.telefone})).output;
 Object.assign(data,{checkoutIdentityToken:id.token,checkoutIdentityRevision:id.revision,idempotencyKey:'fixture-order-000000001'});
 const paid=await call('/checkout/confirmar',{...data,pagamento:{forma:'Online',mode:'ONLINE_NOW'}});assert.equal(paid.status,403);assert.equal(docs.get(product).estoque,5);
 const first=await call('/checkout/confirmar',data);assert.equal(first.status,200);assert.equal(docs.get(product).estoque,4);
 const existing=docs.get('lojas/fixture/pedidos/'+first.output.id);assert.equal(existing.paymentMode,'AGREED_LATER');assert.equal(existing.status,'Pendente');assert.equal(existing.ownerUid,null);
 const replay=await call('/checkout/confirmar',data);assert.equal(replay.output.id,first.output.id);assert.equal(docs.get(product).estoque,4);
 docs.delete('lojas/fixture/pedidos/'+first.output.id);const replayDeleted=await call('/checkout/confirmar',data);assert.equal(replayDeleted.output.id,first.output.id);assert.equal(docs.get(product).estoque,4);const conflict=await call('/checkout/confirmar',{...data,subtotal:11});assert.equal(conflict.status,409);assert.equal(docs.get(product).estoque,4);
 const legacy=await call('/checkout/confirmar',{...data,pagamento:{forma:'Pix'}});assert.equal(legacy.status,200);assert.equal(docs.get(product).estoque,3);
 const phone=(await call('/checkout/identity',{mode:'legacy_phone',clientId:'person',phone:data.cliente.telefone})).output;
 const phoneOrder={...data,cliente:{...data.cliente,id:'person'},checkoutIdentityToken:phone.token,checkoutIdentityRevision:phone.revision};
 assert.equal((await call('/checkout/confirmar',phoneOrder)).status,200);
 docs.get('clientes/person').authOwnerUid='real-owner';assert.equal((await call('/checkout/confirmar',{...phoneOrder,idempotencyKey:'new-fixture-order-000001'})).status,403);
 assert.equal((await call('/checkout/identity',{mode:'legacy_phone',clientId:'person',phone:data.cliente.telefone})).status,403);
 docs.set('lojas/fixture',{storeConfigVersion:1});assert.equal((await call('/checkout/config')).output.agreedLater,false);
});
