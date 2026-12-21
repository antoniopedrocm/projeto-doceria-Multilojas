const {card1xSnapshot}=require('./card-1x-fee-policy');
const STORES=['ana-guimaraes-matriz','ana-guimaraes-garavelo'];
const ROOT='integrations/onlinePaymentAdmissions';
const WEBHOOK='https://us-central1-ana-guimaraes.cloudfunctions.net/checkoutPaymentWebhook';
const REDIRECT='https://anaguimaraesdoceria.com.br/payment-return.html';
const unavailable=()=>Object.assign(Error('Pagamento online ainda não homologado para esta loja.'),{httpStatus:503,code:'ONLINE_PAYMENT_NOT_HOMOLOGATED'});
const isHex=id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id);
function createAdmissionPolicy({db,projectId}) {
  return async function configuration(storeId,tx=null) {
    if(projectId!=='ana-guimaraes'||!STORES.includes(storeId))throw unavailable();
    const read=ref=>tx?tx.get(ref):ref.get();
    const other=STORES.find(id=>id!==storeId);
    const [gate,own,peer]=await Promise.all([read(db.doc(ROOT)),read(db.doc(`lojas/${storeId}/configuracoesInternas/infinitepay`)),read(db.doc(`lojas/${other}/configuracoesInternas/infinitepay`))]);
    const g=gate.data(),c=own.data(),o=peer.data(),approval=g?.stores?.[storeId];
    if(g?.projectId!==projectId||g.state!=='READY'||approval?.state!=='APPROVED'||approval.storeId!==storeId||!isHex(approval.proofId)||typeof approval.approvedBy!=='string'||!approval.approvedBy||c?.enabled!==true||c.handle!=='ana_guimares'||c.card1xFeePayer!=='STORE'||c.redirectUrl!==REDIRECT||c.webhookUrl!==WEBHOOK)throw unavailable();
    const shared=c.sharedHandle,otherShared=o?.sharedHandle;
    if(o?.handle!==c.handle||shared?.enabled!==true||otherShared?.enabled!==true||shared.mode!=='UNTIL_REVOKED'||otherShared.mode!==shared.mode||typeof shared.id!=='string'||!shared.id||shared.id!==otherShared.id||'expiresAt'in shared||'expiresAt'in otherShared)throw unavailable();
    let snapshot;try{snapshot=card1xSnapshot(c,storeId,projectId);}catch{throw unavailable();}
    const validation=c.card1xFeeBinding?.validation;
    if(!snapshot||snapshot.payer!=='STORE'||snapshot.baselineAssuredInstallments!==1||snapshot.assuredInstallments!==1||validation?.state!=='VERIFIED_NO_PAYMENT'||validation.secretVersion!==snapshot.secretVersion||approval.secretVersion!==snapshot.secretVersion||approval.handle!==snapshot.handle)throw unavailable();
    const proof=(await read(db.doc('integrations/onlinePaymentHomologation/attempts/'+approval.proofId))).data();
    if(proof?.state!=='VERIFIED'||proof.storeId!==storeId||proof.handle!==snapshot.handle||proof.secretVersion!==snapshot.secretVersion||proof.providerVerified!==true||!['pix','credit_card'].includes(proof.captureMethod)||!Number.isSafeInteger(proof.amount)||proof.amount<=0)throw unavailable();
    return {handle:c.handle,redirectUrl:c.redirectUrl,webhookUrl:c.webhookUrl,sendCustomerData:c.sendCustomerData!==false,sendDeliveryAddress:c.sendDeliveryAddress!==false,card1xFeePolicySnapshot:snapshot};
  };
}
module.exports={createAdmissionPolicy,unavailable,STORES,WEBHOOK,REDIRECT};
