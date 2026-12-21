const {createHash}=require('node:crypto');
const {FieldValue}=require('firebase-admin/firestore');
const {card1xSnapshot}=require('./card-1x-fee-policy');
const {assertPaid,validateCheckoutUrl,paymentError}=require('./checkout-payment');
const {inspectPaymentSignal}=require('./payment-signal-policy');
const {createPaymentVerification}=require('./payment-verification');
const ROOT='integrations/onlinePaymentHomologation';
const HOOK='https://us-central1-ana-guimaraes.cloudfunctions.net/checkoutHomologationWebhook';
const SLOTS=Object.freeze({MATRIZ_PIX:{storeId:'ana-guimaraes-matriz',method:'pix'},GARAVELO_CARD:{storeId:'ana-guimaraes-garavelo',method:'credit_card'}});
const hash=value=>createHash('sha256').update(value).digest('hex');
const refuse=()=>paymentError('Janela de homologação indisponível ou já utilizada.',409);
const validWindow=id=>typeof id==='string'&&/^[\w-]{16,80}$/.test(id);
function createHomologation({db,provider,resolveCredential,authorizeOwner,now=Date.now}) {
  const control=db.doc(ROOT+'/control/window');
  const attempts=db.collection(ROOT+'/attempts');
  const time=()=>FieldValue.serverTimestamp();
  const checkProvider=createPaymentVerification({db,now,provider:{check:async input=>{
    const row=(await attempts.doc(input.order_nsu).get()).data();
    if(!row||row.handle!==input.handle)throw refuse();
    const auth=await resolveCredential(row.snapshot,{storeId:row.storeId,handle:row.handle});
    return provider.check(input,{apiKey:auth.apiKey});
  }}});
  function windowAllowed(w,windowId,slot,instant) {
    return w?.state==='OPEN'&&w.projectId==='ana-guimaraes'&&w.id===windowId&&validWindow(windowId)&&typeof w.authorizedBy==='string'&&!!w.authorizedBy&&Number.isSafeInteger(w.expiresAt)&&w.expiresAt>instant&&w.expiresAt<=instant+3600000&&w.slots?.[slot]===true;
  }
  function view(id,p){return {id,storeId:p.storeId,state:p.state,captureMethod:p.captureMethod||null,expiresAt:p.expiresAt,checkoutUrl:p.state==='READY'&&p.expiresAt>now()?p.checkoutUrl||null:null};}
  async function begin(input,request) {
    const slot=SLOTS[input?.slot];if(!slot||input?.confirmNoPaymentBySystem!==true||!validWindow(input.windowId))throw refuse();
    const actor=await authorizeOwner(request,slot.storeId),id=hash(JSON.stringify(['homologation-v1',input.windowId,input.slot])),ref=attempts.doc(id),cfgRef=db.doc(`lojas/${slot.storeId}/configuracoesInternas/infinitepay`);
    const initial=await db.runTransaction(async tx=>{
      const [w,c,old]=await Promise.all([tx.get(control),tx.get(cfgRef),tx.get(ref)]),window=w.data(),config=c.data(),prior=old.data(),instant=now();
      if(prior){if(prior.storeId!==slot.storeId||prior.method!==slot.method)throw refuse();return {duplicate:true,row:prior};}
      if(!windowAllowed(window,input.windowId,input.slot,instant)||config?.enabled===true||config?.handle!=='ana_guimares'||config.card1xFeePayer!=='STORE'||config.card1xFeeBinding?.validation?.state!=='VERIFIED_NO_PAYMENT')throw refuse();
      const snapshot=card1xSnapshot(config,slot.storeId,db.projectId);if(!snapshot||snapshot.assuredInstallments!==1||snapshot.baselineAssuredInstallments!==1||snapshot.payer!=='STORE')throw refuse();
      const row={schemaVersion:1,windowId:input.windowId,slot:input.slot,storeId:slot.storeId,method:slot.method,handle:config.handle,secretVersion:snapshot.secretVersion,snapshot,amount:100,expiresAt:Math.min(window.expiresAt,instant+30*60000),state:'CREATING',actorUid:actor.uid,createdAt:time()};
      tx.create(ref,row);return{duplicate:false,row};
    });
    if(initial.duplicate)return view(id,initial.row);
    const row=initial.row;
    try {
      const credential=await resolveCredential(row.snapshot,{storeId:row.storeId,handle:row.handle});
      // The persisted slot is consumed before the external call, including lost ACKs.
      if(!windowAllowed((await control.get()).data(),input.windowId,input.slot,now())||row.expiresAt<=now())throw refuse();
      const latest=(await cfgRef.get()).data();if(latest?.handle!==row.handle||latest?.card1xFeeBinding?.secretVersion!==row.secretVersion||latest.enabled===true)throw refuse();
      const result=await provider.create({handle:row.handle,order_nsu:id,items:[{quantity:1,price:100,description:'Homologação técnica InfinitePay - NÃO É PEDIDO COMERCIAL'}],redirect_url:'https://anaguimaraesdoceria.com.br/?public=1',webhook:{url:HOOK,events:['paid']},options:{assured_installments:1,single_payment:true,valid_until:new Date(row.expiresAt).toISOString(),require_delivery_address:false,payment_methods_enabled:slot.method==='credit_card'?['credit_card']:['credit_card','pix']}},{apiKey:credential.apiKey});
      const url=validateCheckoutUrl(result.url);
      await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(current.state==='CREATING')tx.update(ref,{state:'READY',checkoutUrl:url,createdLinkAt:time()});});
      return view(id,(await ref.get()).data());
    }catch{await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(current?.state==='CREATING')tx.update(ref,{state:'REVIEW_REQUIRED',reviewReason:'LINK_DISPATCH_UNCERTAIN',updatedAt:time()});});throw paymentError('A homologação requer conferência. Não gere outro link para a mesma tentativa.',409);}
  }
  async function status(input,request){const slot=SLOTS[input?.slot];if(!slot||!validWindow(input.windowId))throw refuse();await authorizeOwner(request,slot.storeId);const id=hash(JSON.stringify(['homologation-v1',input.windowId,input.slot])),p=(await attempts.doc(id).get()).data();return p?view(id,p):{id,state:'NOT_STARTED',storeId:slot.storeId};}
  async function reconcile(input){
    const signal=inspectPaymentSignal(input);if(signal.action!=='VERIFY_APPROVAL')throw paymentError('Notificação inválida.',400);
    const{orderNsu:id,transactionNsu,slug}=signal.references,ref=attempts.doc(id),row=(await ref.get()).data();if(!row)throw paymentError('Tentativa de homologação não encontrada.',404);
    const receiptRef=db.collection('checkoutReceipts').doc(hash(`${row.handle}:${transactionNsu}`));const existing=(await receiptRef.get()).data();if(existing?.paymentId===id&&existing.type==='HOMOLOGATION')return{ok:true,state:row.state};
    const paid=await checkProvider({handle:row.handle,order_nsu:id,transaction_nsu:transactionNsu,slug});if(paid?.success!==true||paid?.paid!==true)throw paymentError('Pagamento ainda não confirmado.',409);
    let matches=false;try{assertPaid(paid,100);matches=paid.capture_method===row.method&&paid.paid_amount===100&&(row.method!=='credit_card'||paid.installments===1);}catch{}
    return db.runTransaction(async tx=>{const [a,r]=await Promise.all([tx.get(ref),tx.get(receiptRef)]),current=a.data(),prior=r.data();if(!current||current.secretVersion!==row.secretVersion||current.handle!==row.handle||prior&&prior.paymentId!==id)throw refuse();if(prior)return{ok:true,state:current.state};if(current.state==='VERIFIED')throw refuse();const state=matches?'VERIFIED':'REVIEW_REQUIRED';tx.create(receiptRef,{type:'HOMOLOGATION',paymentId:id,handle:row.handle,transactionNsu,slug,amount:Number.isSafeInteger(paid.amount)?paid.amount:null,paidAmount:Number.isSafeInteger(paid.paid_amount)?paid.paid_amount:null,captureMethod:typeof paid.capture_method==='string'?paid.capture_method:null,outcome:state,createdAt:time()});tx.update(ref,{state,providerVerified:matches,captureMethod:typeof paid.capture_method==='string'?paid.capture_method:null,amount:100,paidAmount:Number.isSafeInteger(paid.paid_amount)?paid.paid_amount:null,transactionNsu,slug,verifiedAt:time()});return{ok:true,state};});
  }
  return {begin,status,reconcile};
}
module.exports={createHomologation,SLOTS,HOOK};
