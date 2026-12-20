const admin = require('firebase-admin');
const {onRequest, HttpsError} = require('firebase-functions/v2/https');
const {createStaffCustomerDirectory, createDirectoryAuthorizer} = require('./staff-customer-directory');
const {bindProdStaffPolicy} = require('./prod-staff-policy.cjs');
const {isUserActive} = require('./user-status-core');
const {createDirectoryApp} = require('./directory-app');

const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (project && project !== 'ana-guimaraes') throw new Error('DIRECTORY_PROD_PROJECT_MISMATCH');
admin.initializeApp({projectId:'ana-guimaraes'});
const db = admin.firestore();
const policy = bindProdStaffPolicy({db, HttpsError, isUserActive});
const authorize = createDirectoryAuthorizer({db, ...policy});
const directory = createStaffCustomerDirectory({db, authorize});
exports.staffCustomerDirectory = onRequest({
  region:'us-central1', maxInstances:2, concurrency:10, timeoutSeconds:120,
  cors:['https://anaguimaraesdoceria.com.br','https://www.anaguimaraesdoceria.com.br',
    'https://ana-guimaraes.web.app','https://ana-guimaraes.firebaseapp.com']
}, createDirectoryApp({adminAuth:admin.auth(), directory}));
