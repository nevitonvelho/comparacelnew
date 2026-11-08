<script lang="ts">
 import {onMount} from 'svelte';
 import {session,initSession,login} from '../../lib/session-store';
 import LoadingSkeleton from './LoadingSkeleton.svelte';
 let busy=false,error='';
 onMount(initSession);
 async function enter(){busy=true;error='';try{await login();}catch{error='Não foi possível entrar. Permita a janela de login e tente novamente.';}finally{busy=false;}}
</script>
{#if $session.loading}
 <LoadingSkeleton variant="header" label="Carregando sua conta…" />
{:else if $session.user}
 <a class="header-action" href="/minha-conta?aba=favoritos" aria-label="Meus favoritos">♡ <span>Favoritos</span></a>
 <a class="header-action" href="/minha-conta" aria-label="Minha conta"><span class="account-avatar">{#if $session.user.photoURL}<img src={$session.user.photoURL} alt="" width="32" height="32" referrerpolicy="no-referrer" />{:else}{$session.user.displayName?.slice(0,1)||'C'}{/if}</span><span>{$session.user.displayName?.split(' ')[0]||'Minha conta'}</span></a>
{:else}
 <button class="btn account-login" onclick={enter} disabled={$session.loading||busy}><img src="/brand/google-g.png" alt="" width="18" height="18" />{busy?'Entrando…':'Entrar com Google'}</button>
{/if}
{#if error}<span role="alert">{error}</span>{/if}
