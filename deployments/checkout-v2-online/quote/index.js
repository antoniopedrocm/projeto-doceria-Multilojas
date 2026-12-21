'use strict';
const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');
const {createPaymentService,InfinitePayProvider,paymentError}=require('./checkout-payment');
const {createCardFeeCredentials}=require('./card-1x-fee-credentials');
const {createHomologation}=require('./payment-homologation');
const projectId=process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||'ana-guimaraes';if(projectId!=='ana-guimaraes')throw Error('CHECKOUT_PROJECT_MISMATCH');
admin.initializeApp({projectId});const db=admin.firestore(),provider=new InfinitePayProvider(),resolveCredential=createCardFeeCredentials({projectId});
const service=createPaymentService({db,admin,provider,resolveCardFeeCredentials:resolveCredential,projectId});
const cors=['https://anaguimaraesdoceria.com.br','https://www.anaguimaraesdoceria.com.br','https://ana-guimaraes.web.app','https://ana-guimaraes.firebaseapp.com'];
const runtime={region:'us-central1',serviceAccount:'checkout-payments@ana-guimaraes.iam.gserviceaccount.com',timeoutSeconds:90,maxInstances:5,concurrency:10};
async function verifiedToken(req,required=false){const header=req.headers?.authorization||req.rawRequest?.headers?.authorization;if(!header&&!required)return null;const value=typeof header==='string'&&/^Bearer ([A-Za-z0-9._~-]+)$/.exec(header)?.[1];let token;try{if(value)token=await admin.auth().verifyIdToken(value,true);}catch{}if(!token||token.firebase?.sign_in_provider==='anonymous')throw paymentError('Entre novamente.',401);return token;}
function forbidPreview(req){if(req.headers?.['x-customer-preview']||req.rawRequest?.headers?.['x-customer-preview']||req.data?.previewSession||req.body?.previewSession)throw paymentError('Indisponível no modo de visualização.',403);}
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function http(handler,{browser=false}={}){return onRequest({...runtime,cors:browser?cors:false},async(req,res)=>{res.set('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({ok:false});try{return res.json(await handler(req));}catch(e){const code=Number(e.httpStatus)||500;return res.status(code).json({ok:false,message:code<500?e.message:'Operação temporariamente indisponível. Consulte o estado antes de repetir.'});}});}
exports.checkoutPaymentStart=http(async req=>{forbidPreview(req);const d=req.body||{};if(Object.keys(d).some(k=>!['paymentId','checkoutIdentityToken','checkoutIdentityRevision'].includes(k))||!hex(d.paymentId)||!hex(d.checkoutIdentityToken)||!Number.isSafeInteger(d.checkoutIdentityRevision))throw paymentError('Identificação inválida.',400);const token=await verifiedToken(req);return service.start(d.paymentId,token?.uid||null,{token:d.checkoutIdentityToken,revision:d.checkoutIdentityRevision});},{browser:true});
exports.checkoutPaymentStatus=http(async req=>{const d=req.body||{},token=await verifiedToken(req);if(!hex(d.paymentId))throw paymentError('Pedido inválido.',400);await service.status(d.paymentId,token?.uid,d.paymentReturnToken);if(d.transaction_nsu&&(d.slug||d.invoice_slug)){try{await service.reconcile({order_nsu:d.paymentId,transaction_nsu:d.transaction_nsu,slug:d.slug||d.invoice_slug});}catch(e){if(e.httpStatus!==409)throw e;}}return service.status(d.paymentId,token?.uid,d.paymentReturnToken);},{browser:true});
exports.checkoutPaymentWebhook=http(req=>service.reconcile(req.body));
async function authorizeOwner(request,storeId){forbidPreview(request);const claims=await verifiedToken(request,true);if(claims.uid!==request.auth?.uid)throw paymentError('Entre novamente.',401);const p=(await db.doc('users/'+claims.uid).get()).data(),role=p?.role?.trim().toLowerCase();const stores=Array.isArray(p?.lojaIds)&&p.lojaIds.length?p.lojaIds:Array.isArray(p?.lojas)&&p.lojas.length?p.lojas:Array.isArray(p?.lojaId)?p.lojaId:typeof p?.lojaId==='string'?[p.lojaId]:[];if(!['dono','owner'].includes(role)||p.ativo===false||p.authDisabled===true||p.firebaseAuthDisabled===true||String(p.status||'').toLowerCase()==='inativo'||(stores.length&&!stores.includes(storeId)))throw paymentError('Acesso financeiro negado.',403);return {uid:claims.uid};}
const homologation=createHomologation({db,provider,resolveCredential,authorizeOwner});
function ownerCall(handler){return onCall({...runtime,cors},async request=>{try{if(!request.auth?.uid)throw paymentError('Entre novamente.',401);return await handler(request.data,request);}catch(e){const code=e.httpStatus===401?'unauthenticated':e.httpStatus===403?'permission-denied':e.httpStatus===400?'invalid-argument':'failed-precondition';throw new HttpsError(code,e.httpStatus&&e.httpStatus<500?e.message:'Não foi possível concluir a homologação. Consulte o estado antes de repetir.');}});}
exports.checkoutHomologationCreate=ownerCall(homologation.begin);
exports.checkoutHomologationStatus=ownerCall(homologation.status);
exports.checkoutHomologationWebhook=http(req=>homologation.reconcile(req.body));
const {defineSecret}=require('firebase-functions/params');
const {createQuote}=require('./online-freight-proof');
const {createAdmissionPolicy}=require('./payment-admission');
const mapKey=defineSecret('doceria-checkout-maps-server-prod');
exports.checkoutDeliveryQuote=onRequest({...runtime,cors,secrets:[mapKey]},async(req,res)=>{
  res.set('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({ok:false});
  try {forbidPreview(req);const d=req.body||{},token=await verifiedToken(req);if(!hex(d.checkoutIdentityToken)||!Number.isSafeInteger(d.checkoutIdentityRevision))throw paymentError('Identificação inválida.',400);return res.json(await createQuote({db,apiKey:mapKey.value(),admission:createAdmissionPolicy({db,projectId}),storeId:d.storeId,token:d.checkoutIdentityToken,revision:d.checkoutIdentityRevision,address:d.address,uid:token?.uid}));}
  catch(e){const code=Number(e.httpStatus)||503;return res.status(code).json({message:code<500?e.message:'Frete online indisponível.'});}
});
