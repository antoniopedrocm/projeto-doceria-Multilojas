const {HttpsError}=require('firebase-functions/v2/https');
function extractStoreIds(profile) {
  const data=profile || {};
  const validate=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,150}$/.test(id) && id!=='__all__';
  for(const field of ['lojaIds','lojas']) {
    if(Object.hasOwn(data,field) && (!Array.isArray(data[field]) || data[field].some(id=>!validate(id)))) {
      throw new HttpsError('permission-denied','Atribuições de loja inválidas.');
    }
  }
  const primary=Array.isArray(data.lojaId)?data.lojaId:data.lojaId==null||data.lojaId===''?[]:[data.lojaId];
  if(primary.some(id=>!validate(id))) throw new HttpsError('permission-denied','Atribuições de loja inválidas.');
  const stores=data.lojaIds?.length?data.lojaIds:data.lojas?.length?data.lojas:primary;
  if([...(data.lojas||[]),...primary].some(id=>!stores.includes(id))) {
    throw new HttpsError('permission-denied','Atribuições de loja contraditórias.');
  }
  return [...new Set(stores)];
}
function authorizeRequest(adminAuth, handler) {
  return async request=>{
    const header=request.rawRequest?.headers?.authorization;
    const token=typeof header==='string' && /^Bearer ([A-Za-z0-9._~-]+)$/.exec(header)?.[1];
    let claims;
    try {if(token) claims=await adminAuth.verifyIdToken(token,true);} catch {}
    if(!claims?.uid || claims.uid!==request.auth?.uid) throw new HttpsError('unauthenticated','Entre novamente.');
    return handler(request);
  };
}
function draftWrite(service) {
  return request=>{
    const data=request.data||{};
    if(!['CREATE','UPDATE'].includes(data.action)) {
      throw new HttpsError('failed-precondition','Ativação, inativação e exclusão aguardam integração do cardápio canônico.');
    }
    if(data.patch?.onlineEnabled === true) {
      throw new HttpsError('failed-precondition','Pagamento online exige homologação própria.');
    }
    return service.write(request);
  };
}
module.exports={extractStoreIds,authorizeRequest,draftWrite};
