<script lang="ts">
 import PopularProducts from './PopularProducts.svelte';
 import CommunityRankings from './CommunityRankings.svelte';
 export let view:string;export let data:any;
</script>
{#if view==='popular'}<PopularProducts {data}/>{:else}<CommunityRankings {data}/>{/if}
