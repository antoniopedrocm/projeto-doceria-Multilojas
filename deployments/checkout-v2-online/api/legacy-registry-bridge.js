const {createCustomerRegistry}=require('./customer-registry');
const {normalizeCustomerPhone}=require('./customer-phone');
const validPhone=value=>{try{return normalizeCustomerPhone(value);}catch{return null;}};
const unavailable=()=>Object.assign(Error('O telefone do cadastro precisa ser conferido. Atualize sua conta antes de continuar.'),{httpStatus:409,code:'CUSTOMER_PHONE_CHANGE_REQUIRES_VERIFICATION'});
function createLegacyRegistryBridge({db,registry=createCustomerRegistry({db})}) {
  const root=db.doc('integrations/customerRegistry');
  async function ready(tx=null){return (await (tx?tx.get(root):root.get())).data()?.state==='READY';}
  async function register(data,storeId){
    const phone=validPhone(data.telefone);
    if(!phone || !await ready())return null;
    const result=await registry.createOrGet({phone:phone.e164,data:{...data,lojaId:storeId,lojasVisitadas:[storeId],numeroDeCompras:0,valorEmCompras:0}});
    return result;
  }
  async function guardMutation(tx,existing,data,visitOnly){
    if(visitOnly || !Object.prototype.hasOwnProperty.call(data,'telefone') || !await ready(tx))return;
    const previous=validPhone(existing?.telefone || existing?.phone_number), next=validPhone(data.telefone);
    if(previous?.e164!==next?.e164)throw unavailable();
  }
  return {register,guardMutation,ready};
}
module.exports={createLegacyRegistryBridge};
