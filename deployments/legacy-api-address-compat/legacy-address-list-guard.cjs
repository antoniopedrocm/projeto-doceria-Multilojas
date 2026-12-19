'use strict';
const {isDeepStrictEqual}=require('node:util');

// The legacy menu can only identify a deletion by returning the surviving list.
// Accept a single deletion of the current list, never write client-supplied
// surviving records. A stale/cross-session list must be refreshed.
function safeLegacyAddressRemoval(current, remaining) {
  const conflict=()=>Object.assign(new Error('Os endereços mudaram. Recarregue antes de excluir.'),{httpStatus:409,code:'ADDRESS_LIST_STALE'});
  if (!Array.isArray(current) || !Array.isArray(remaining)) throw conflict();
  if (isDeepStrictEqual(current,remaining)) return {changed:false,addresses:current};
  if (current.length!==remaining.length+1) throw conflict();
  let removed=-1;
  let cursor=0;
  for(let index=0;index<current.length;index++){
    if(cursor<remaining.length && isDeepStrictEqual(current[index],remaining[cursor])){
      cursor++;
    } else if(removed===-1){
      removed=index;
    } else {
      throw conflict();
    }
  }
  if(removed===-1 || cursor!==remaining.length) throw conflict();
  return {changed:true,addresses:current.filter((_,index)=>index!==removed)};
}
module.exports={safeLegacyAddressRemoval};

