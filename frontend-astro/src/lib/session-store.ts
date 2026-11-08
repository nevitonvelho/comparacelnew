import { writable, get } from 'svelte/store';
import { loginWithGoogle, readSession, updateSessionUser } from '../../../lib/session-client';
import { publicProductSlug, selectProduct, type Product } from '../../../lib/product-model';
import type { AuthUser } from '../../../lib/auth-user';
export type LibraryKind = 'likedProducts' | 'likedComparisons' | 'savedComparisons';
export type LibraryEntry = { id: string; productIds: string[] };
export const session = writable<{user: AuthUser | null; loading: boolean; error: string}>({user:null,loading:true,error:''});
export const library = writable<Record<LibraryKind,LibraryEntry[]>>({likedProducts:[],likedComparisons:[],savedComparisons:[]});
export const libraryReady = writable(false);
export const selection = writable<string[]>([]);
export const notice = writable('');
let initialized = false;
let version = 0;
async function request(body: unknown) {
 const response = await fetch('/api/data',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result = await response.json(); if(!response.ok) throw new Error(result.error || 'Não foi possível acessar seus dados.'); return result;
}
export async function loadLibrary() {
 const uid=get(session).user?.uid; if(!uid)return;
 libraryReady.set(false);
 const kinds:LibraryKind[]=['likedProducts','likedComparisons','savedComparisons'];
 const entries=await Promise.all(kinds.map(async kind=>{
  const result=await request({action:'read',reference:{type:'query',path:`users/${uid}/${kind}`,constraints:[]}});
  return [kind,result.documents.map((doc:any)=>({id:doc.path.split('/').at(-1),productIds:kind==='likedProducts'?[doc.data.productId]:doc.data.productIds}))];
 }));
 if(get(session).user?.uid===uid){library.set(Object.fromEntries(entries) as Record<LibraryKind,LibraryEntry[]>);libraryReady.set(true);}
}
async function refresh() {
 const current=++version;
 try {const user=await readSession();if(current!==version)return;updateSessionUser(user);session.set({user,loading:false,error:''});if(user)await loadLibrary();}
 catch {if(current===version)session.update(s=>({...s,loading:false,error:'Não foi possível atualizar sua conta. Tente novamente.'}));}
}
export function initSession() {
 if(initialized||typeof window==='undefined')return;
 initialized=true;
 try{const ids=JSON.parse(sessionStorage.getItem('comparacel-selection')||'[]');if(Array.isArray(ids))selection.set([...new Set(ids.filter(id=>typeof id==='string'&&/^[a-z0-9-]{1,400}$/.test(id)))].slice(0,2) as string[]);}catch{/* sessionStorage blocked or corrupt: start with an empty selection */}
 selection.subscribe(ids=>{try{sessionStorage.setItem('comparacel-selection',JSON.stringify(ids));}catch{/* sessionStorage blocked or full: the selection stays in memory */}});
 void refresh();
 const visible=()=>{if(document.visibilityState==='visible')void refresh();};
 window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
 window.setInterval(visible,300000);
}
export async function login() {
 const user=await loginWithGoogle();++version;updateSessionUser(user);session.set({user,loading:false,error:''});await loadLibrary();return user;
}
export async function logout() {
 const response=await fetch('/api/auth/session',{method:'DELETE',credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw new Error('Não foi possível sair da conta.');
 ++version;updateSessionUser(null);session.set({user:null,loading:false,error:''});library.set({likedProducts:[],likedComparisons:[],savedComparisons:[]});libraryReady.set(false);
}
export function saved(kind:LibraryKind,ids:string[]) {const key=[...ids].sort().join('|');return get(library)[kind].find(item=>[...item.productIds].sort().join('|')===key);}
export async function toggleLibrary(kind:LibraryKind,ids:string[]) {
 const user=get(session).user||await login();
 if(!get(libraryReady))throw new Error('Aguarde o carregamento dos favoritos.');
 const canonical=[...ids].sort(),item=saved(kind,ids),id=item?.id||(kind==='likedProducts'?canonical[0]:canonical.join('-vs-'));
 await request({action:item?'delete':'set',reference:{type:'document',path:`users/${user.uid}/${kind}/${id}`,id},data:item?undefined:{...(kind==='likedProducts'?{productId:canonical[0]}:{productIds:canonical}),createdAt:{__comparacel_server_timestamp:true}}});
 await loadLibrary();notice.set(item?'Removido da sua conta.':kind==='savedComparisons'?'Comparação salva na sua conta.':'Adicionado aos seus favoritos.');
}
export function choose(product:Product,products:Product[]) {const next=selectProduct(get(selection),product,products);if(next.error)notice.set(next.error);else selection.set(next.ids);}
export const comparisonPath=(ids:string[])=>ids.length===2?'/comparar/'+ids.map(publicProductSlug).sort().join('-vs-'):'/comparar';
