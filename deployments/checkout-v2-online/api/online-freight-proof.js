const crypto = require('node:crypto');
const {loadStoreFreightConfig, validateFreightCoordinates, quoteFreight, orderFreightSnapshot} = require('./freight-core');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fail = (message='Confirme o endereço novamente antes de pagar.') => Object.assign(new Error(message), {httpStatus:409,code:'ONLINE_FREIGHT_REQUIRED'});
const normalizeAddress = value => {
  if (typeof value !== 'string' || value.trim().length < 12 || value.length > 500 || value === 'Retirar na Loja') throw fail();
  return value.trim().replace(/\s+/g,' ');
};
function fingerprint(config) {
  const {lat,lng}=validateFreightCoordinates(config);
  if (config.freteACombinar === true) throw fail('Combine o pagamento e o frete com a loja.');
  return hash(JSON.stringify([lat,lng,Number(config.valorPorKm),Number(config.valorMinimoFrete??2)]));
}
const quoteRef = (db,id) => db.doc('integrations/onlinePaymentQuotes/quotes/'+id);
const contextPath = token => {
  if (!/^[a-f0-9]{64}$/.test(token||'')) throw fail();
  return 'checkoutPayments/_identity/contexts/'+hash(token);
};
async function validateProof({db,tx,storeId,token,revision,address,id,primaryData,now=Date.now()}) {
  if (!/^[a-f0-9]{64}$/.test(id||'')) throw fail();
  const normalized=normalizeAddress(address), path=contextPath(token);
  const config=await loadStoreFreightConfig({db,storeId,primaryData,read:ref=>tx.get(ref)});
  const configHash=fingerprint(config);
  const proof=(await tx.get(quoteRef(db,id))).data();
  if (!proof || proof.state!=='READY' || proof.storeId!==storeId || proof.contextPath!==path || proof.revision!==revision || proof.addressHash!==hash(normalized) || proof.configHash!==configHash || proof.expiresAt<=now || !Number.isFinite(proof.distanceKm) || proof.distanceKm<0) throw fail();
  return orderFreightSnapshot({config,quote:quoteFreight({config,distanceKm:proof.distanceKm}),storeId,distanceKm:proof.distanceKm});
}
async function createQuote({db,admission,apiKey,storeId,token,revision,address,uid,fetchImpl=fetch,now=Date.now}) {
  const normalized=normalizeAddress(address), path=contextPath(token);
  const checked=await db.runTransaction(async tx=>{
    await admission(storeId,tx);
    const context=(await tx.get(db.doc(path))).data();
    if (!context || context.storeId!==storeId || context.revision!==revision || context.expiresAt<=now() || !['legacy_phone','strong_auth'].includes(context.mode) || (context.mode==='strong_auth' && context.ownerUid!==uid)) throw fail();
    const config=await loadStoreFreightConfig({db,storeId,read:ref=>tx.get(ref)});
    const configHash=fingerprint(config), addressHash=hash(normalized), id=hash(JSON.stringify([path,revision,storeId,addressHash,configHash,Math.floor(now()/600000)]));
    const ref=quoteRef(db,id), prior=(await tx.get(ref)).data();
    if (prior?.state==='READY' && prior.expiresAt>now()) return {id,prior,config};
    if (prior) throw fail('Cotação em processamento. Aguarde antes de tentar novamente.');
    const counter=db.doc('integrations/onlinePaymentQuotes/limits/'+hash(path)), limit=(await tx.get(counter)).data();
    const count=limit?.until>now()?limit.count:0;
    if (count>=8) throw fail('Limite de consultas de frete atingido. Tente mais tarde.');
    tx.set(counter,{count:count+1,until:limit?.until>now()?limit.until:now()+600000});
    tx.create(ref,{state:'REQUESTING',storeId,contextPath:path,revision,addressHash,configHash,expiresAt:now()+600000});
    return {id,config};
  });
  if (checked.prior) return {quoteId:checked.id,...quoteFreight({config:checked.config,distanceKm:checked.prior.distanceKm})};
  const {lat,lng}=validateFreightCoordinates(checked.config);
  const query=new URLSearchParams({origins:`${lat},${lng}`,destinations:normalized,mode:'driving',language:'pt-BR',region:'br',key:apiKey});
  let distance;
  try {
    const result=await fetchImpl('https://maps.googleapis.com/maps/api/distancematrix/json?'+query,{redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!result.ok)throw fail();
    const data=await result.json(), element=data.rows?.[0]?.elements?.[0];
    if(data.status!=='OK'||element?.status!=='OK'||!Number.isSafeInteger(element.distance?.value)||element.distance.value<0)throw fail();
    distance=element.distance.value/1000;
  } catch {await quoteRef(db,checked.id).update({state:'FAILED'});throw fail('Não foi possível calcular a rota de entrega. Combine o pagamento com a loja.');}
  await quoteRef(db,checked.id).update({state:'READY',distanceKm:distance,expiresAt:now()+600000});
  return {quoteId:checked.id,...quoteFreight({config:checked.config,distanceKm:distance})};
}
module.exports={validateProof,createQuote};
