import {PAYMENT_CHOICES,paymentSelection} from './checkout-payment-choice.mjs';

const functionsBase='https://us-central1-ana-guimaraes.cloudfunctions.net';
const key=store=>`doceria:checkout-v2:attempt:${store}`;
function readAttempt(store) {
  const value=sessionStorage.getItem(key(store));
  return value ? JSON.parse(value) : null;
}
export async function installOfflineChoices(selects,base,store) {
  try {
    const response=await fetch(`${base}/checkout/config?lojaId=${encodeURIComponent(store)}`,{cache:'no-store'});
    if (!response.ok) return;
    const config=await response.json();if(!config.agreedLater)return;
    for (const select of selects) {
      if (!select || select.querySelector('[value="AGREED_LATER"]')) continue;
      const group=document.createElement('optgroup');group.label='Checkout';
      for (const [value,choice] of Object.entries(PAYMENT_CHOICES)) {
        const option=document.createElement('option');option.value=value;option.textContent=choice.label;
        if (value==='ONLINE_NOW' && (!config.enabled || select.id==='guest-payment-method')){option.disabled=true;option.textContent+=' (em breve)';}
        group.append(option);
      }
      const before=select.options[1] || null;
      select.insertBefore(group,before);
      const help=document.createElement('p');help.className='text-sm text-gray-600 mt-2';help.hidden=true;
      help.id=`${select.id}-v2-help`;select.setAttribute('aria-describedby',help.id);select.after(help);
      const update=()=>{help.hidden=!PAYMENT_CHOICES[select.value];help.textContent=PAYMENT_CHOICES[select.value]?.helper||'';};
      select.addEventListener('change',update);update();
    }
  } catch { /* Previously available checkout stays usable if the new capability is unavailable. */ }
}
export async function prepareOfflineAttempt(order,base,store) {
  let existing;
  try { existing=readAttempt(store); } catch (error) { if (PAYMENT_CHOICES[order.pagamento.forma]) throw Error('Não foi possível iniciar o pedido neste navegador.'); }
  let pending;try{pending=JSON.parse(sessionStorage.getItem('doceria-payment-pending')||'null');}catch{/* A malformed cache grants no access. */}
  if(pending?.paymentId){window.location.assign('/payment-return.html?order_nsu='+encodeURIComponent(pending.paymentId));throw Error('Consulte o pedido que está aguardando pagamento.');}
  const online=order.pagamento.forma==='ONLINE_NOW';
  if(online && (!order.cliente.id || order.origem!=='Plataforma'))throw Error('Identifique-se para pagar pela plataforma.');
  if (!PAYMENT_CHOICES[order.pagamento.forma]) {
    if (existing) throw Error('Há um pedido aguardando confirmação. Selecione Combinar Pagamento e tente novamente.');
    return;
  }
  order.pagamento=paymentSelection(order.pagamento.forma,true);
  const body=JSON.stringify(order);
  const fingerprint=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  let attempt=existing;
  if (attempt && attempt.fingerprint!==fingerprint) throw Error('Há um pedido aguardando confirmação com outros dados. Consulte a loja antes de reenviar.');
  if (!attempt) {
    const response=await fetch(`${base}/checkout/identity?lojaId=${encodeURIComponent(store)}`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:order.cliente.id?'legacy_phone':'guest',phone:order.cliente.telefone,clientId:order.cliente.id})
    });
    const context=await response.json();
    if (!response.ok || !/^[a-f0-9]{64}$/.test(context.token || '') || !Number.isInteger(context.revision)) throw Error(context.message || 'Não foi possível identificar o pedido.');
    attempt={fingerprint,token:context.token,revision:context.revision,idempotencyKey:crypto.randomUUID()};
    sessionStorage.setItem(key(store),JSON.stringify(attempt));
  }
  if(online && order.cliente.endereco!=='Retirar na Loja' && !attempt.onlineFreightQuote){
    const response=await fetch(`${functionsBase}/checkoutDeliveryQuote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({storeId:store,checkoutIdentityToken:attempt.token,checkoutIdentityRevision:attempt.revision,address:order.cliente.endereco})});
    const quote=await response.json();
    if(!response.ok || !/^[a-f0-9]{64}$/.test(quote.quoteId||'') || !Number.isFinite(quote.valorFrete)) {
      sessionStorage.removeItem(key(store));throw Object.assign(Error(quote.message||'Não foi possível calcular o frete online.'),{onlineRetry:true});
    }
    if(Math.abs(quote.valorFrete-order.valorFrete)>0.009){
      sessionStorage.removeItem(key(store));throw Object.assign(Error('O frete foi atualizado. Revise o total e confirme novamente.'),{onlineRetry:true,valorFrete:quote.valorFrete});
    }
    attempt.onlineFreightQuote=quote.quoteId;sessionStorage.setItem(key(store),JSON.stringify(attempt));
  }
  Object.assign(order,{checkoutIdentityToken:attempt.token,checkoutIdentityRevision:attempt.revision,idempotencyKey:attempt.idempotencyKey,...(attempt.onlineFreightQuote?{onlineFreightQuote:attempt.onlineFreightQuote}:{})});
}
export function finishOfflineAttempt(order,store) {
  if(order.pagamento.mode==='AGREED_LATER') sessionStorage.removeItem(key(store));
}
export function rejectOfflineAttempt(order,store,status,code) {
  if (['AGREED_LATER','ONLINE_NOW'].includes(order.pagamento.mode) && status>=400 && status<500 && !['CHECKOUT_ATTEMPT_CONFLICT','CHECKOUT_IDENTITY','CHECKOUT_STRONG_AUTH_REQUIRED'].includes(code)) sessionStorage.removeItem(key(store));
}

// The reservation is durable before creating a provider link. Every retry
// uses the same identity and payment ID.
export async function startOnlinePayment(order,store,result) {
  if(!/^[a-f0-9]{64}$/.test(result.paymentId||'')||!(/^[a-f0-9]{64}$/.test(result.paymentReturnToken||'')))throw Error('Reserva aguardando conferência. Consulte a loja.');
  const prior=readAttempt(store);
  const pending={paymentId:result.paymentId,storeId:store,menu:location.pathname,token:order.checkoutIdentityToken,revision:order.checkoutIdentityRevision};
  sessionStorage.setItem('doceria-payment-return:'+result.paymentId,JSON.stringify({token:result.paymentReturnToken}));
  sessionStorage.setItem('doceria-payment-pending',JSON.stringify(pending));
  sessionStorage.setItem('doceria-payment-last',JSON.stringify({paymentId:result.paymentId}));
  if(prior?.idempotencyKey===order.idempotencyKey)sessionStorage.removeItem(key(store));
  return resumeOnlinePayment(pending);
}

export async function resumeOnlinePayment(pending) {
  const returnUrl='/payment-return.html?order_nsu='+encodeURIComponent(pending.paymentId);
  try {
    const response=await fetch(`${functionsBase}/checkoutPaymentStart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paymentId:pending.paymentId,checkoutIdentityToken:pending.token,checkoutIdentityRevision:pending.revision})});
    const data=await response.json();
    if(response.ok && data.checkoutUrl && data.payment_status==='PENDING') {
      const url=new URL(data.checkoutUrl);
      if(url.protocol==='https:' && (url.hostname==='checkout.infinitepay.com.br'||url.hostname==='infinitepay.io'||url.hostname.endsWith('.infinitepay.io')) && !url.username && !url.password && !url.port){window.location.assign(url.href);return;}
    }
  }catch{/* Preserve the same payment attempt on ambiguous transport. */}
  window.location.assign(returnUrl);
}
