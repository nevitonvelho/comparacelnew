<script lang="ts">
 import {onMount} from 'svelte';
 import {initSession,selection,notice,comparisonPath} from '../../lib/session-store';
 onMount(initSession);
</script>
{#if $notice}<div class="feedback-toast" role="status"><span>{$notice}</span><button aria-label="Fechar aviso" onclick={()=>notice.set('')}>×</button></div>{/if}
{#if $selection.length}<aside class="selection-dock" data-comparison-dock aria-label="Produtos selecionados"><strong>{$selection.length} {$selection.length===1?'produto selecionado':'produtos selecionados'}</strong><button class="btn" onclick={()=>selection.set([])}>Limpar</button><a class="btn explore-button" href={comparisonPath($selection)} data-dock-link>Comparar →</a></aside>{/if}
