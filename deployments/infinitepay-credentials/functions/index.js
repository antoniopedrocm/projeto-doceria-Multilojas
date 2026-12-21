'use strict';

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { createPaymentSettings } = require('./payment-settings');
const { createPaymentCredentials } = require('./payment-credentials');
const { createInfinitePaySecretStore } = require('./infinitepay-secret-store');

const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (projectId && projectId !== 'ana-guimaraes') throw new Error('CREDENTIAL_PROD_PROJECT_MISMATCH');
admin.initializeApp({ projectId: 'ana-guimaraes' });
const db = admin.firestore();
const ROLE_OWNER = 'dono';
const ROLE_MANAGER = 'gerente';
const ROLE_ATTENDANT = 'atendente';
const ROLE_ACCOUNTANT = 'contador';
const ROLE_CLIENT = 'cliente';
const normalizeRole = (role) => {
  if (!role || typeof role !== 'string') return ROLE_ATTENDANT;
  const value = role.trim().toLowerCase();
  if (value === ROLE_MANAGER) return ROLE_ATTENDANT;
  if ([ROLE_OWNER, ROLE_MANAGER, ROLE_ATTENDANT, ROLE_ACCOUNTANT, ROLE_CLIENT].includes(value)) {
    return value;
  }
  if (value === 'client') return ROLE_CLIENT;
  if (value === 'accountant') return ROLE_ACCOUNTANT;
  if (value === 'owner') return ROLE_OWNER;
  // A legacy admin alias or an unreviewed manager is not a financial grant.
  if (value === 'admin') return ROLE_ATTENDANT;
  return ROLE_ATTENDANT;
};
const extractStoreIds = (profile) => {
  if (!profile) return [];
  if (Array.isArray(profile.lojaIds) && profile.lojaIds.length) return profile.lojaIds;
  if (Array.isArray(profile.lojas) && profile.lojas.length) return profile.lojas;
  if (Array.isArray(profile.lojaId) && profile.lojaId.length) return profile.lojaId;
  if (typeof profile.lojaId === 'string' && profile.lojaId.trim().length) return [profile.lojaId.trim()];
  return [];
};
const settings = createPaymentSettings({ db, admin, normalizeRole, extractStoreIds });
const credentials = createPaymentCredentials({
  db, HttpsError, projectId: 'ana-guimaraes',
  authorizeRequest: settings.authorizeCredential,
  authorizeTransaction: settings.authorizeTransaction,
  secretStore: createInfinitePaySecretStore({ projectId: 'ana-guimaraes' }),
});
const runtime = {
  region: 'us-central1', serviceAccount: 'payment-credentials@ana-guimaraes.iam.gserviceaccount.com',
  timeoutSeconds: 120, maxInstances: 2, concurrency: 10,
  cors: ['https://www.anaguimaraesdoceria.com.br','https://anaguimaraesdoceria.com.br',
    'https://ana-guimaraes.web.app','https://ana-guimaraes.firebaseapp.com'],
};
const closed = () => new HttpsError('failed-precondition', 'Vendas InfinitePay não habilitadas nesta etapa.');
const allowedStores = new Set(['ana-guimaraes-matriz','ana-guimaraes-garavelo']);
function secure(handler) {
  return async request => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Entre novamente.');
    if (request.rawRequest?.headers?.['x-customer-preview'] || request.data?.previewSession) {
      throw new HttpsError('permission-denied', 'Indisponível no modo administrativo de cliente.');
    }
    const header = request.rawRequest?.headers?.authorization;
    const token = typeof header === 'string' && /^Bearer ([A-Za-z0-9._~-]+)$/.exec(header)?.[1];
    let claims;
    try { if (token) claims = await admin.auth().verifyIdToken(token, true); } catch {}
    if (!claims || claims.uid !== request.auth.uid) throw new HttpsError('unauthenticated', 'Entre novamente.');
    if (!allowedStores.has(request.data?.storeId)) throw new HttpsError('permission-denied', 'Selecione Matriz ou Garavelo.');
    return handler(request);
  };
}
exports.paymentSettingsGet = onCall(runtime, secure(settings.get));
exports.paymentSettingsSave = onCall(runtime, secure(req => {
  const config = req.data?.config;
  if (config?.enabled !== false || config?.handle !== 'ana_guimares' || config?.card1xFeePayer !== 'STORE') {
    throw closed();
  }
  return settings.save(req);
}));
exports.paymentCredentialSave = onCall(runtime, secure(req => {
  if (req.data?.handle !== 'ana_guimares') throw closed();
  return credentials.save(req);
}));
exports.paymentCredentialActivate = onCall(runtime, secure(credentials.activate));

exports.paymentCredentialRenew = onCall(runtime, secure(credentials.renew));
