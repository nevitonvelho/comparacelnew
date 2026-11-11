<script lang="ts">
 import Icon from './Icon.svelte';
 export let eyebrow:string;export let title:string;export let accent:string;export let description:string;
 export let benefits:{icon:string,title:string,text:string}[]=[];
</script>
<header class="discovery-hero"><div class="discovery-copy"><p class="discovery-eyebrow">{eyebrow}</p><h1>{title}<br/><em>{accent}</em></h1><p class="discovery-description">{description}</p></div><aside class="discovery-benefits">{#each benefits as benefit}<div><span><Icon name={benefit.icon} size={23}/></span><p><strong>{benefit.title}</strong>{benefit.text}</p></div>{/each}</aside></header>
<style>
 .discovery-hero{display:grid;grid-template-columns:1.5fr 1fr;align-items:center;gap:26px;min-height:270px;position:relative;isolation:isolate;overflow:hidden}.discovery-copy{padding:28px 0;z-index:1}.discovery-eyebrow{font-size:10px;color:#6002f5;letter-spacing:1.8px;font-weight:800;margin:0 0 12px}.discovery-copy h1{font-size:clamp(30px,3.5vw,45px);line-height:1.08;letter-spacing:-1.8px;font-weight:850;margin:0 0 14px;color:#181222}.discovery-copy em{color:#5a02e7;font-style:normal}.discovery-description{font-size:14px;color:#7880a0;line-height:1.6;max-width:440px;margin:0;font-weight:550}.discovery-benefits{border:1px solid #eee3ff;border-radius:13px;background:#ffffff80;padding:20px;display:grid;gap:18px}.discovery-benefits>div{display:flex;gap:12px;align-items:center}.discovery-benefits span{display:grid;place-items:center;flex-shrink:0;width:42px;height:42px;border-radius:50%;background:#f4edff;color:#6103fa}.discovery-benefits p{margin:0;color:#7b819e;font-size:11px;line-height:1.6}.discovery-benefits strong{display:block;font-size:12px;color:#1d1629}
 @media(max-width:950px){.discovery-hero{grid-template-columns:1.5fr 1fr}.discovery-benefits{display:none}}
 @media(max-width:640px){.discovery-hero{grid-template-columns:minmax(0,1fr);min-height:245px}.discovery-copy h1{font-size:33px;letter-spacing:-1.2px}.discovery-description{max-width:300px;font-size:13px}.discovery-copy{padding-block:30px}}
</style>
