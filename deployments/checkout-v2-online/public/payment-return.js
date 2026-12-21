import {resumeOnlinePayment} from './checkout-v2-legacy.mjs';
import {customerMenuDestination} from './customer-area-v2/store-links.mjs';
const apiBaseUrl='https://us-central1-ana-guimaraes.cloudfunctions.net';
const status=document.getElementById('status');const button=document.getElementById('check');
const params=new URLSearchParams(window.location.search);
let saved={};try{saved=JSON.parse(sessionStorage.getItem('doceria-payment-pending') || '{}') || {};}catch{ /* Invalid cache grants no access. */ }
let last={};try{last=JSON.parse(sessionStorage.getItem('doceria-payment-last') || '{}') || {};}catch{ /* Reference only, never authority. */ }
const paymentId=params.get('order_nsu') || saved.paymentId || last.paymentId;
const returnLink=document.getElementById('return-menu');
if(returnLink)returnLink.href=['/cardapio-matriz','/cardapio-garavelo','/cardapio-festa','/cardapio-matriz.html','/cardapio-garavelo.html','/cardapio-festa.html'].includes(saved.menu)?saved.menu:customerMenuDestination(sessionStorage);
let credential=null;
try {credential=JSON.parse(sessionStorage.getItem('doceria-payment-return:'+paymentId) || 'null')?.token;} catch { /* A missing capability does not grant access. */ }
async function paymentStatusHeaders() {
  const headers={'Content-Type':'application/json'};
  if(credential)return headers;
  try {
    const response=await fetch('/__/firebase/init.json',{cache:'no-store',redirect:'error'}),config=await response.json();
    if(!response.ok||config.projectId!=='ana-guimaraes'||config.authDomain!=='ana-guimaraes.firebaseapp.com')return headers;
    const [appSdk,authSdk]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js')]);
    const app=appSdk.getApps().find(a=>a.name==='customer-area-read')||appSdk.initializeApp(config,'customer-area-read');
    const auth=authSdk.getAuth(app);await authSdk.setPersistence(auth,authSdk.browserSessionPersistence);await auth.authStateReady();
    const user=auth.currentUser;if(user&&!user.isAnonymous&&user.providerData.some(p=>['google.com','password'].includes(p.providerId)))headers.Authorization='Bearer '+await user.getIdToken();
  }catch{/* Without a verified owner or return capability, status remains private. */}
  return headers;
}
const resume=document.createElement('button');resume.textContent='Continuar pagamento';resume.hidden=true;button.after(resume);resume.onclick=()=>{resume.disabled=true;resumeOnlinePayment(saved);};
function clearPending(){if(saved.paymentId===paymentId){sessionStorage.removeItem('doceria-payment-pending');resume.hidden=true;}}
async function check() {
  button.disabled=true;
  try {
    if(!paymentId) throw new Error('Pedido não identificado. Consulte Minha Conta ou fale com a loja.');
    const r=await fetch(`${apiBaseUrl}/checkoutPaymentStatus`,{method:'POST',headers:await paymentStatusHeaders(),body:JSON.stringify({paymentId,paymentReturnToken:credential,transaction_nsu:params.get('transaction_nsu'),slug:params.get('slug')||params.get('invoice_slug')}),signal:AbortSignal.timeout(20000)});
    const data=await r.json();if(!r.ok) throw new Error(data.message || 'Não foi possível consultar.');
    resume.hidden=!(data.payment_status==='PENDING'&&!data.requiresReview&&saved.paymentId===paymentId&&/^[a-f0-9]{64}$/.test(saved.token||''));
    if(data.requiresReview) status.textContent='Seu pagamento ou pedido precisa de conferência pela loja. Não refaça o pagamento.';
    else if(data.payment_status==='EXPIRED') {clearPending();status.textContent='A reserva expirou. Não pague o link antigo. Se já pagou, consulte novamente ou fale com a loja.';}
    else if(data.payment_status==='PAID') {status.textContent='Pagamento confirmado! Seu pedido foi enviado à loja.';
      let current;try{current=JSON.parse(sessionStorage.getItem('doceria-payment-pending') || 'null');}catch{ /* Preserve a different or ambiguous attempt. */ }
      if(current?.paymentId===paymentId)sessionStorage.removeItem('doceria-payment-pending');button.hidden=true;}
    else if(data.payment_status==='REFUNDED') {clearPending();status.textContent='Estorno registrado e conciliado pela loja.';}
    else if(data.payment_status==='CANCELLED') {clearPending();status.textContent='Pagamento cancelado. Não pague o link antigo.';}
    else status.textContent=data.requiresReview?'Seu pedido precisa de uma conferência pela loja. Não refaça o pagamento.':'Aguardando confirmação do pagamento. Você pode consultar novamente em instantes.';
  } catch(e) {status.textContent=e.message;}
  finally {button.disabled=false;}
}
button.onclick=check;check();
