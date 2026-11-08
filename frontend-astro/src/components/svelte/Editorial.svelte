<script lang="ts">export let sections:any[]=[];export let links:any[]=[];</script>
{#if sections?.length}<section class="editorial-copy">{#each sections as section}<section><h2>{section.heading||section.title}</h2>{#each (section.body||section.text||'').split(/\n\s*\n/) as paragraph}<p>{paragraph}</p>{/each}</section>{/each}</section>{/if}
{#if links?.length}<nav class="editorial-links" aria-label="Continue sua pesquisa">{#each links as link}<a class="btn btn-outline" href={link.path||link.href||link.url}>{link.label||link.title}</a>{/each}</nav>{/if}
