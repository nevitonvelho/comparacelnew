<script lang="ts">
 export let label='Carregando conteúdo…';
 export let variant:'account'|'cards'|'pairs'|'inline'|'header'='cards';
 export let count=3;
</script>

<div class="loading-placeholder" class:header-placeholder={variant==='header'} class:inline-placeholder={variant==='inline'} role="status" aria-busy="true" aria-label={label}>
 <span class="sr-only">{label}</span>
 <div aria-hidden="true">
  {#if variant==='header'}
   <div class="header-shapes"><div class="skeleton avatar small"></div><div class="skeleton line"></div></div>
  {:else if variant==='inline'}
   <div class="inline-shapes"><div class="skeleton line"></div><div class="skeleton line short"></div></div>
  {:else}
   {#if variant==='account'}<div class="profile-shapes"><div class="skeleton avatar"></div><div class="profile-lines"><div class="skeleton line short"></div><div class="skeleton line"></div></div></div>{/if}
   <div class="placeholder-grid" class:pair-grid={variant==='pairs'}>
    {#each Array(count) as _}
     <div class="placeholder-card">
      <div class="placeholder-images">{#each Array(variant==='pairs'?2:1) as _}<div class="skeleton picture"></div>{/each}</div>
      <div class="skeleton line short"></div><div class="skeleton line"></div><div class="skeleton line"></div><div class="skeleton action"></div>
     </div>
    {/each}
   </div>
  {/if}
 </div>
</div>

<style>
 .loading-placeholder{min-width:0;width:100%;margin-block:20px}
 .skeleton{border-radius:8px}
 .line{height:14px;width:100%}.short{width:60%}
 .avatar{width:64px;height:64px;border-radius:50%;flex-shrink:0}.avatar.small{width:24px;height:24px}
 .profile-shapes{display:flex;align-items:center;gap:16px;margin-bottom:32px}.profile-lines{display:grid;gap:16px;width:min(280px,70%)}
 .placeholder-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}.pair-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
 .placeholder-card{display:grid;gap:16px;padding:20px;border:1px solid #ebe6f2;border-radius:16px;background:white;min-width:0}
 .placeholder-images{display:flex;gap:12px}.picture{height:160px;flex:1;min-width:0}.action{height:40px;margin-top:8px}
 .inline-placeholder{max-width:240px;margin-block:8px}.inline-shapes{display:grid;gap:12px}
 .header-placeholder{width:159px;margin:0}.header-shapes{height:36px;display:flex;align-items:center;gap:12px;padding:6px 12px;border-radius:8px;background:#ffffff14}.header-shapes .line{flex:1;background:#ffffff35}.header-shapes .avatar{background:#ffffff35}
 @media(max-width:1000px){.placeholder-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.pair-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
 @media(max-width:640px){.placeholder-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pair-grid{grid-template-columns:1fr}.placeholder-card{padding:12px}.picture{height:136px}}
 @media(prefers-reduced-motion:reduce){.skeleton{animation:none}}
</style>
