import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('shopee-portal.js',import.meta.url),'utf8');
function fixture(){
 const href='https://shopee.com.br/product/10/20',name='Headset JBL Quantum 100 Preto';
 const state={code:0,price:'R$ 199,90',calls:[],data:{item_id:20,product_link:href,long_link:href+'?utm_source=an_123&utm_medium=affiliates',batch_item_for_item_card_full:{itemid:20,shopid:10,name,image:'image',brand_name:'JBL',condition:1,stock:2,cb_option:false}}};
 const nodes={'.detail-info .name':{textContent:name},'.view-product':{href},'.ItemCardPrice__wrap':{get textContent(){return state.price;},getClientRects:()=>[1]},'.offer-img':{src:'https://down-br.img.susercontent.com/file/image'}};
 const document={querySelector:selector=>nodes[selector]};Object.defineProperty(document,'cookie',{get(){throw Error('No cookie access');}});
 async function search(args){const path="/offer/product/list";state.calls.push({path,args});return {code:state.code,data:{list:[{item_id:20,item_link:href,item_name:name,price:19990000,sales:10}]}};}
 async function detail(args){if(state.transportStatus)throw {response:{status:state.transportStatus}};const path="/offer/product";state.calls.push({path,args});return {code:state.code,data:state.data};}
 const runtime=()=>({search,detail});runtime.m={123:function(){return "/offer/product/list";}};
 const ctx={URL,Date,document,location:{protocol:'https:',hostname:'affiliate.shopee.com.br',pathname:'/offer/product_offer/20'},webpackChunkaffiliate_network:{push:entry=>entry[2](runtime)}};
 vm.createContext(ctx);vm.runInContext(source,ctx);return {ctx,state,nodes,href};
}
test('Shopee uses the portal client to search, collect and retain its own affiliate link across reinjection',async()=>{
 const {ctx,state,href}=fixture();ctx.location.pathname='/offer/product_offer';const results=await ctx.comparacelShopeeSearch('JBL Quantum 100');assert.equal(results[0].price,199.9);assert.equal(results[0].portalUrl,'https://affiliate.shopee.com.br/offer/product_offer/20');assert.equal(state.calls[0].args.keyword,'JBL Quantum 100');
 ctx.location.pathname='/offer/product_offer/20';const capture=await ctx.comparacelShopeeCollect();assert.equal(capture.price,199.9);assert.equal(capture.source,'shopee');assert.equal(capture.pageUrl,href);assert.equal(ctx.comparacelShopeeCondition(),'new');vm.runInContext(source,ctx);assert.equal(ctx.comparacelShopeeAffiliate(href),state.data.long_link);
 assert.throws(()=>ctx.comparacelShopeeAffiliate('https://shopee.com.br/product/10/99'));
});
test('Shopee refuses stale DOM, changed identities, price ranges and bare non-affiliate links',async()=>{
 for(const alter of [f=>f.state.data.item_id=99,f=>f.state.data.batch_item_for_item_card_full.shopid=11,f=>f.nodes['.detail-info .name'].textContent='Outro produto',f=>f.state.price='R$ 199,90 - R$ 299,90',f=>Object.assign(f.state.data.batch_item_for_item_card_full,{price_min:1,price_max:2})]){
  const f=fixture();alter(f);await assert.rejects(f.ctx.comparacelShopeeCollect());
 }
 const f=fixture();f.state.data.long_link=f.href;await f.ctx.comparacelShopeeCollect();assert.throws(()=>f.ctx.comparacelShopeeAffiliate(f.href));
});
test('Shopee reports unknown/used conditions and foreign origin without inventing evidence',async()=>{
 const f=fixture();delete f.state.data.batch_item_for_item_card_full.condition;await f.ctx.comparacelShopeeCollect();assert.equal(f.ctx.comparacelShopeeCondition(),'unknown');
 f.state.data.batch_item_for_item_card_full.condition=2;f.state.data.batch_item_for_item_card_full.cb_option=true;await f.ctx.comparacelShopeeCollect();assert.equal(f.ctx.comparacelShopeeCondition(),'used');assert.equal(f.ctx.comparacelShopeeShipping(),'international');
});
test('Shopee login and changed portal errors stop without constructing affiliate URLs',async()=>{
 const f=fixture();f.state.code=401;await assert.rejects(f.ctx.comparacelShopeeCollect(),/login/);
 const denied=fixture();denied.state.transportStatus=403;await assert.rejects(denied.ctx.comparacelShopeeCollect(),error=>error.code==='SHOPEE_LOGIN_REQUIRED');
 const g=fixture();g.ctx.location.hostname='evil.example';await assert.rejects(g.ctx.comparacelShopeeCollect(),/portal/);
});
