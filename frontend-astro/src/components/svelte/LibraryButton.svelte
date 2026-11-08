<script lang="ts">
 import {library,session,libraryReady,toggleLibrary,notice,type LibraryKind} from '../../lib/session-store';
 export let kind:LibraryKind='likedProducts';export let ids:string[];export let compact=false;
 let busy=false;
 $: active=$library[kind].some(item=>[...item.productIds].sort().join('|')===[...ids].sort().join('|'));
 $: accessible=kind==='savedComparisons'?(active?'Remover comparação salva':'Salvar comparação'):kind==='likedProducts'?(active?'Remover produto dos favoritos':'Favoritar produto'):(active?'Remover comparação dos favoritos':'Favoritar comparação');
 async function toggle(){busy=true;try{await toggleLibrary(kind,ids);}catch(error){notice.set(error instanceof Error?error.message:'Não foi possível salvar.');}finally{busy=false;}}
</script>
<button class:active class="favorite-control" aria-label={accessible} aria-pressed={active} disabled={busy||$session.loading||Boolean($session.user&&!$libraryReady)} onclick={toggle}>{kind==='savedComparisons'?(active?'▣':'▢'):(active?'♥':'♡')}{#if !compact}<span>{busy?'Salvando…':kind==='savedComparisons'?(active?'Comparação salva':'Salvar comparação'):(active?'Favoritado':'Favoritar')}</span>{/if}</button>
