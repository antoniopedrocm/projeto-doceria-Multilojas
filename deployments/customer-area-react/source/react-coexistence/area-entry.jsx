import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import CustomerShell from '../area-exata/shell/src/customer/CustomerShell';
import {bindAreaRuntime,logoutCanonicalSession} from './isolated-runtime';
import {customerAreaToMenu} from '../area-exata/browser/menu-return.mjs';

function AreaSession({auth,sdk}) {
  const [user,setUser]=useState(undefined);
  useEffect(()=>sdk.onAuthStateChanged(auth,setUser),[auth,sdk]);
  if (user===undefined) return <p role="status">Carregando acesso…</p>;
  const uid=user && !user.isAnonymous ? user.uid : null;
  return <CustomerShell key={uid || 'login'} uid={uid} sessionAuth={auth} onLogout={logoutCanonicalSession}/>;
}

export function mountIsolatedArea(host,options) {
  if (!host) throw Error('Contêiner da Área ausente.');
  const unbind=bindAreaRuntime(options);
  const url=new URL(window.location.href);
  let storage;
  try { storage=window.sessionStorage; } catch {}
  url.searchParams.set('returnTo',customerAreaToMenu({
    search:url.search,origin:url.origin,referrer:host.ownerDocument.referrer,
  },storage));
  window.history.replaceState(null,'',url.pathname+url.search);
  const root=createRoot(host);
  root.render(<AreaSession auth={options.auth} sdk={options.sdk}/>);
  return ()=>{ root.unmount(); unbind(); };
}
