import {customerAreaEntryPath, customerMenuDestination} from './store-links.mjs';

const menus = new Set(['/cardapio-matriz','/cardapio-garavelo','/cardapio-festa']);

export function menuToCustomerArea({pathname}, storage) {
  const menu = pathname.replace(/\.html$/,'');
  if (!menus.has(menu)) throw new Error('Menu not authorized for Customer Area navigation.');
  return customerAreaEntryPath({pathname:menu,search:''},storage);
}

export function customerAreaToMenu({search, origin, referrer}, storage) {
  const destination = customerMenuDestination(storage, search, {referrer,origin});
  return menus.has(destination) ? destination : '/cardapio-matriz';
}

