import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {httpsCallable} from 'firebase/functions';
import InfinitePaySettings from './InfinitePaySettings';
jest.mock('firebase/functions',()=>({httpsCallable:jest.fn()}));
global.IS_REACT_ACT_ENVIRONMENT=true;
test('production settings configures the authorised store without opening sales',async()=>{
 const element=document.createElement('div');document.body.append(element);const root=createRoot(element);
 const record={config:{enabled:false,handle:'',sendCustomerData:true,sendDeliveryAddress:true,card1xFeePayer:'STORE'},version:0,history:[],operationalReady:false,credential:{available:false}};
 const get=jest.fn().mockResolvedValue({data:record}),save=jest.fn().mockResolvedValue({data:{saved:true}});
 httpsCallable.mockImplementation((f,name)=>name==='paymentSettingsSave'?save:get);
 const functions={};
 try{
  await act(async()=>root.render(<InfinitePaySettings functions={functions} storeId={null}/>));
  expect(element.textContent).toContain('Selecione uma loja específica');
  expect(get).not.toHaveBeenCalled();
  await act(async()=>root.render(<InfinitePaySettings functions={functions} storeId="ana-guimaraes-matriz"/>));
  expect(get).toHaveBeenCalledWith({storeId:'ana-guimaraes-matriz'});
  expect(element.querySelector('input').value).toBe('ana_guimares');
  expect(element.querySelector('input').readOnly).toBe(true);
  expect(element.querySelector('input[type=checkbox]').disabled).toBe(true);
  expect(element.querySelector('select').value).toBe('STORE');
  expect(element.querySelector('select').options[1].disabled).toBe(true);
  expect(element.querySelector('input[type=password]')).toBeNull();
  await act(async()=>[...element.querySelectorAll('button')].find(b=>b.textContent==='Revisar e salvar').click());
  await act(async()=>[...element.querySelectorAll('[role=dialog] button')].find(b=>b.textContent==='Confirmar').click());
  expect(save).toHaveBeenCalledWith(expect.objectContaining({storeId:'ana-guimaraes-matriz',config:expect.objectContaining({enabled:false,handle:'ana_guimares',card1xFeePayer:'STORE'}),expectedVersion:0,expectedHandle:''}));
 }finally{act(()=>root.unmount());element.remove();}
});

