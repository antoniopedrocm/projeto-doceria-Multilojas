'use strict';
const logger = require('firebase-functions/logger');
const {readErrorBody, diagnostic} = require('./infinitepay-diagnostics');
function paymentError(message, httpStatus = 409) {return Object.assign(new Error(message), {httpStatus});}
const cents = value => {const n = Math.round(Number(value)*100);if (!Number.isSafeInteger(n) || n <= 0) throw paymentError('Valor de pagamento inválido.',400);return n;};
function assertPaid(result, expectedAmount) {
  if (result?.success !== true || result?.paid !== true) throw paymentError('Pagamento ainda não confirmado.');
  if (!Number.isSafeInteger(result.amount) || result.amount !== expectedAmount || !Number.isSafeInteger(result.paid_amount) || result.paid_amount < expectedAmount) throw paymentError('Valor recebido não corresponde ao pedido.');
  if (!['pix','credit_card'].includes(result.capture_method)) throw paymentError('Forma de pagamento não reconhecida.');
}
function validateCheckoutUrl(raw){const url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443')||!(url.hostname==='infinitepay.io'||url.hostname.endsWith('.infinitepay.io')||url.hostname==='checkout.infinitepay.com.br'))throw paymentError('Link de pagamento inválido.',502);return url.href;}
class InfinitePayProvider {
  constructor({fetchImpl = fetch, logError = entry => logger.error('InfinitePay request failed', entry)} = {}) {
    this.fetch = fetchImpl;
    this.logError = logError;
  }
  async post(path, body,credentials) {
    let response;
    const record = details => {
      // Logging failures must not retry the request or expose upstream exceptions.
      try {this.logError(diagnostic({path, body, response, ...details}));} catch (_) { /* controlled error below */ }
    };
    try {
      response = await this.fetch(`https://api.checkout.infinitepay.io/${path}`, {method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(path==='links'&&credentials?.apiKey?{'X-Api-Key':credentials.apiKey}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    } catch (error) {
      record({kind:'network_error',error});
      throw paymentError('A InfinitePay não respondeu. Consulte o pedido antes de tentar novamente.',path === 'links' ? 502 : 500);
    }
    if (!response.ok) {
      let sample;
      let error;
      try {sample = await readErrorBody(response);} catch (readError) {error = readError;}
      record({kind:'http_error',sample,error});
      throw Object.assign(paymentError('A InfinitePay não respondeu. Consulte o pedido antes de tentar novamente.',502),{providerStatus:response.status});
    }
    try {return await response.json();} catch (error) {
      record({kind:'invalid_response',error});
      throw paymentError('A InfinitePay não respondeu. Consulte o pedido antes de tentar novamente.',path === 'links' ? 502 : 500);
    }
  }
  create(payload,credentials) {return this.post('links', payload,credentials);}
  check(payload) {return this.post('payment_check',payload);}
}

module.exports = { InfinitePayProvider, assertPaid, validateCheckoutUrl };
