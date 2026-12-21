import {PAYMENT_CHOICES,paymentSelection} from './checkout-payment-choice.mjs';

const key=store=>`doceria:checkout-v2:attempt:${store}`;
function readAttempt(store) {
  const value=sessionStorage.getItem(key(store));
  return value ? JSON.parse(value) : null;
}
export async function installOfflineChoices(selects,base,store) {
  try {
    const response=await fetch(`${base}/checkout/config?lojaId=${encodeURIComponent(store)}`,{cache:'no-store'});
    if (!response.ok || !(await response.json()).agreedLater) return;
    for (const select of selects) {
      if (!select || select.querySelector('[value="AGREED_LATER"]')) continue;
      const group=document.createElement('optgroup');group.label='Checkout';
      for (const [value,choice] of Object.entries(PAYMENT_CHOICES)) {
        const option=document.createElement('option');option.value=value;option.textContent=choice.label;
        if (value==='ONLINE_NOW'){option.disabled=true;option.textContent+=' (em breve)';}
        group.append(option);
      }
      const before=select.options[1] || null;
      select.insertBefore(group,before);
      const help=document.createElement('p');help.className='text-sm text-gray-600 mt-2';help.hidden=true;
      help.id=`${select.id}-v2-help`;select.setAttribute('aria-describedby',help.id);select.after(help);
      const update=()=>{help.hidden=select.value!=='AGREED_LATER';help.textContent=PAYMENT_CHOICES.AGREED_LATER.helper;};
      select.addEventListener('change',update);update();
    }
  } catch { /* Previously available checkout stays usable if the new capability is unavailable. */ }
}
export async function prepareOfflineAttempt(order,base,store) {
  let existing;
  try { existing=readAttempt(store); } catch (error) { if (order.pagamento.forma==='AGREED_LATER') throw Error('Não foi possível iniciar o pedido neste navegador.'); }
  if (order.pagamento.forma==='ONLINE_NOW') throw Error('Pagamento online ainda indisponível.');
  if (order.pagamento.forma!=='AGREED_LATER') {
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
  Object.assign(order,{checkoutIdentityToken:attempt.token,checkoutIdentityRevision:attempt.revision,idempotencyKey:attempt.idempotencyKey});
}
export function finishOfflineAttempt(order,store) {
  if(order.pagamento.mode==='AGREED_LATER') sessionStorage.removeItem(key(store));
}
export function rejectOfflineAttempt(order,store,status,code) {
  if (order.pagamento.mode==='AGREED_LATER' && status>=400 && status<500 && !['CHECKOUT_ATTEMPT_CONFLICT','CHECKOUT_IDENTITY','CHECKOUT_STRONG_AUTH_REQUIRED'].includes(code)) sessionStorage.removeItem(key(store));
}
