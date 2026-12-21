const {test}=require('node:test');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,setDoc,getDoc,getDocs}=require('firebase/firestore');
const fs=require('node:fs');
test('direct legacy admissions remain valid and versioned drafts are isolated from sales and operational writes',async()=>{
  const env=await initializeTestEnvironment({projectId:'demo-doceria-store-draft',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
  try{
    await env.withSecurityRulesDisabled(async context=>{
      const db=context.firestore();
      await setDoc(doc(db,'lojas','legacy'),{nome:'Legacy fixture'});
      await setDoc(doc(db,'lojas','draft'),{nome:'Draft fixture',storeConfigVersion:1,status:'DRAFT',ativo:false});
      await setDoc(doc(db,'lojas','legacy','produtos','p'),{nome:'Fixture'});
      await setDoc(doc(db,'lojas','draft','produtos','p'),{nome:'Fixture'});
      await setDoc(doc(db,'lojas','legacy','configuracoes','config'),{manualOverride:{mode:'auto'}});
      await setDoc(doc(db,'lojas','draft','configuracoes','config'),{manualOverride:{mode:'force_closed'}});
      await setDoc(doc(db,'users','staff'),{role:'dono',ativo:true});
    });
    const visitor=env.unauthenticatedContext().firestore(), staff=env.authenticatedContext('staff').firestore();
    await assertSucceeds(setDoc(doc(visitor,'pedidos','legacy'),{lojaId:'legacy'}));
    await assertSucceeds(setDoc(doc(visitor,'pedidos','old-shape'),{fixture:true}));
    await assertFails(setDoc(doc(visitor,'pedidos','draft'),{lojaId:'draft'}));
    await assertFails(setDoc(doc(visitor,'pedidos','draft-alias'),{storeId:'draft'}));
    await assertSucceeds(setDoc(doc(staff,'lojas','legacy','pedidos','staff'),{lojaId:'legacy'}));
    await assertFails(setDoc(doc(staff,'lojas','draft','pedidos','staff'),{lojaId:'draft'}));
    await assertSucceeds(getDoc(doc(visitor,'lojas','legacy','produtos','p')));
    await assertFails(getDoc(doc(visitor,'lojas','draft','produtos','p')));
    await assertFails(getDocs(collection(staff,'lojas','draft','produtos')));
    await assertSucceeds(getDoc(doc(visitor,'lojas','legacy','configuracoes','config')));
    await assertFails(getDoc(doc(visitor,'lojas','draft','configuracoes','config')));
    await assertFails(setDoc(doc(staff,'lojas','draft','configuracoes','config'),{manualOverride:{mode:'force_open'}}));
    await assertSucceeds(setDoc(doc(staff,'lojas','legacy','produtos','p2'),{nome:'Fixture'}));
    await assertFails(setDoc(doc(staff,'lojas','draft','produtos','p2'),{nome:'Fixture'}));
    await assertSucceeds(getDocs(collection(staff,'lojas')));
  }finally{await env.cleanup();}
});
