const {test}=require('node:test');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc}=require('firebase/firestore');
const fs=require('node:fs');
test('checkout context and rate limits are server-only for every user; public sales and staff remain available',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-doceria-checkout-identity',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try {
   await env.withSecurityRulesDisabled(async context=>{const db=context.firestore();for(const [path,data] of [['checkoutPayments/_identity/contexts/a',{mode:'guest'}],['rateLimits/phoneLookup/entries/a',{count:1}],['lojas/legacy',{nome:'Legacy'}],['lojas/legacy/produtos/p',{nome:'Fixture'}],['lojas/legacy/configuracoes/config',{manualOverride:{mode:'auto'}}],['users/staff',{role:'dono',ativo:true}]]) await setDoc(doc(db,path),data);});
   const visitor=env.unauthenticatedContext().firestore(), customer=env.authenticatedContext('c',{firebase:{sign_in_provider:'password'}}).firestore(), anon=env.authenticatedContext('anon',{firebase:{sign_in_provider:'anonymous'}}).firestore(), staff=env.authenticatedContext('staff').firestore();
   for(const db of [visitor,customer,anon,staff]) for(const path of ['checkoutPayments/_identity/contexts/a','rateLimits/phoneLookup/entries/a']){await assertFails(getDoc(doc(db,path)));await assertFails(setDoc(doc(db,path),{forged:true}));}
   for(const db of [visitor,anon,customer]){await assertSucceeds(getDoc(doc(db,'lojas/legacy/produtos/p')));await assertSucceeds(getDoc(doc(db,'lojas/legacy/configuracoes/config')));}
   await assertSucceeds(setDoc(doc(staff,'lojas/legacy/produtos/p2'),{nome:'Fixture'}));await assertSucceeds(setDoc(doc(visitor,'pedidos/legacy'),{lojaId:'legacy'}));
 }finally{await env.cleanup();}
});
