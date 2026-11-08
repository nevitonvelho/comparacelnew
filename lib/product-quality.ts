import { productIdentity } from './product-identity';
// Stable URLs need not repeat the current title, but a different named model
// generation needs source review. Capacity/color changes alone do not trigger it.
export function historicalModelConflict(id: string, name: string) {
  const named=(text:string)=>productIdentity({name:text}).models.filter(model=>/^(IPHONE|GALAXY|APPLEWATCH)/.test(model));
  const before=named(id.replace(/-awin-.*$/,'').replaceAll('-',' ')),after=named(name);
  return before.length===1 && after.length===1 && before[0]!==after[0];
}
