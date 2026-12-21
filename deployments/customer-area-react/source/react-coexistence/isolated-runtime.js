// CustomerShell imports this bridge only in the isolated area bundle.
// It owns one Auth app. Legacy checkout Auth and storage are outside this boundary.
export let customerApiBase;
let bound;

export function bindAreaRuntime({auth, functions, sdk, loadController, apiBase, legacyPhoneLookup}) {
  if (bound) throw Error('A sessão da Área já está associada a este shell.');
  if (auth?.app?.name !== 'customer-area-read' || auth.app.options?.projectId !== 'ana-guimaraes' ||
      typeof sdk?.signOut !== 'function' || typeof sdk?.onAuthStateChanged !== 'function' ||
      typeof loadController !== 'function' || typeof legacyPhoneLookup !== 'function') {
    throw Error('A Área requer seu app Auth isolado e os adaptadores aprovados.');
  }
  const api = new URL(apiBase);
  if (api.href !== 'https://us-central1-ana-guimaraes.cloudfunctions.net/api') {
    throw Error('Destino da API da Área inválido.');
  }
  customerApiBase = api.href;
  const context = {auth, functions, sdk, loadController, legacyPhoneLookup};
  bound = context;
  return () => { if (bound===context) bound=undefined; };
}

function current() {
  if (!bound) throw Error('Sessão da Área indisponível.');
  return bound;
}

export function logoutCanonicalSession() {
  const {auth,sdk}=current();
  return sdk.signOut(auth);
}
export function lookupPhoneByStore(data) {
  return current().legacyPhoneLookup(data);
}
export function runtimeFor(sessionAuth) {
  const {auth,functions,sdk}=current();
  if (sessionAuth!==auth) throw Error('Sessão da Área trocada.');
  return {...sdk,auth,functions,logout:logoutCanonicalSession};
}
export function loadCustomerController() {
  return current().loadController();
}
