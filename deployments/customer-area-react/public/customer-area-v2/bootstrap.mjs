const root=document.getElementById('customer-root');
try {
  const response=await fetch('/__/firebase/init.json',{cache:'no-store',credentials:'same-origin',redirect:'error'});
  if(!response.ok) throw Error('Hosting config unavailable');
  const config=await response.json();
  if(config.projectId!=='ana-guimaraes' || config.authDomain!=='ana-guimaraes.firebaseapp.com') throw Error('Unexpected Firebase project');
  const [appSdk,authSdk,functionsSdk]=await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js'),
  ]);
  const app=appSdk.initializeApp(config,'customer-area-read');
  const auth=authSdk.getAuth(app);await authSdk.setPersistence(auth,authSdk.browserSessionPersistence);
  const functions=functionsSdk.getFunctions(app,'us-central1');
  const sdk={...authSdk,...functionsSdk};
  const legacyPhoneLookup=()=>Promise.reject(Error('A verificação por SMS está temporariamente indisponível.'));
  if(!window.DoceriaCustomerArea?.mountIsolatedArea)throw Error('React shell unavailable');
  window.DoceriaCustomerArea.mountIsolatedArea(root,{auth,functions,sdk,loadController:()=>import('./customer-account-core.mjs'),apiBase:'https://us-central1-ana-guimaraes.cloudfunctions.net/api',legacyPhoneLookup});
} catch {
  root.querySelector('[role="status"]').textContent='Não foi possível carregar a Área do Cliente. Tente novamente.';
}
