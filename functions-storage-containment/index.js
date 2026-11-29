const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {getAuth} = require('firebase-admin/auth');
const {getStorage} = require('firebase-admin/storage');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {createProductImageUpload} = require('./product-image-upload');

const app = initializeApp();
exports.uploadProductImage = onCall({region: 'us-central1', memory: '512MiB', concurrency: 2}, createProductImageUpload({
  db: getFirestore(app), auth: getAuth(app), HttpsError, getBucket: () => getStorage(app).bucket(),
}));
