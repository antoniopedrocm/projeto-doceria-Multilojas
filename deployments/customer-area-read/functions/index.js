const admin = require('firebase-admin');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {createCustomerAccount} = require('./checkout-auth');

admin.initializeApp();
const db = admin.firestore();
const customerAccounts = createCustomerAccount({admin, db});

const LOOKUP_CLIENT_ALLOWED_ORIGINS = [
  'https://www.anaguimaraesdoceria.com.br',
  'https://anaguimaraesdoceria.com.br',
  'https://ana-guimaraes.web.app',
  'https://ana-guimaraes.firebaseapp.com',
];

exports.customerAccount = onCall({region:'us-central1', cors:LOOKUP_CLIENT_ALLOWED_ORIGINS}, async request => {
  if(request.rawRequest?.headers?.['x-customer-preview'] || request.data?.previewSession || request.data?.mode==='ADMIN_CUSTOMER_PREVIEW') {
    throw new HttpsError('permission-denied','Indisponível no modo administrativo.');
  }
  return customerAccounts.account(request);
});


function customerHistoryCall(handler) {
  return onCall({region:'us-central1', cors:LOOKUP_CLIENT_ALLOWED_ORIGINS}, async request => {
    if(request.rawRequest?.headers?.['x-customer-preview'] || request.data?.previewSession || request.data?.mode === 'ADMIN_CUSTOMER_PREVIEW') {
      throw new HttpsError('permission-denied', 'Indisponível no modo administrativo.');
    }
    return handler(request);
  });
}

exports.customerOrders = customerHistoryCall(customerAccounts.orders);
exports.customerOrderDetail = customerHistoryCall(customerAccounts.orderDetail);

// Same owner-resolved transaction as the homologated DEV profile.
exports.customerUpdate = customerHistoryCall(customerAccounts.update);
