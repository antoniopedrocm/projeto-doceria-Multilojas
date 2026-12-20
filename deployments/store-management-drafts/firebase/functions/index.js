const admin=require('firebase-admin');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {createStoreManagement}=require('./store-management');
const {getStoreAvailability}=require('./store-availability');
const {bindProdStaffPolicy}=require('./prod-staff-policy.cjs');
const {isUserActive}=require('./user-status-core');
const {extractStoreIds,authorizeRequest,draftWrite}=require('./prod-store-boundary');

const project=process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
if(project && project!=='ana-guimaraes')throw Error('STORE_MANAGEMENT_PROD_PROJECT_MISMATCH');
admin.initializeApp({projectId:'ana-guimaraes'});
const db=admin.firestore();
const policy=bindProdStaffPolicy({db,HttpsError,isUserActive});
const service=createStoreManagement({db,admin,HttpsError,...policy,extractStoreIds,getAvailability:getStoreAvailability});
const common={region:'us-central1',maxInstances:2,concurrency:10,cors:['https://www.anaguimaraesdoceria.com.br','https://anaguimaraesdoceria.com.br','https://ana-guimaraes.web.app','https://ana-guimaraes.firebaseapp.com']};
exports.storeManagementRead=onCall({...common,timeoutSeconds:60},authorizeRequest(admin.auth(),service.read));
exports.storeManagementWrite=onCall({...common,timeoutSeconds:120},authorizeRequest(admin.auth(),draftWrite(service)));
