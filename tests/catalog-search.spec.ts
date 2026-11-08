import {test,expect} from '@playwright/test';
test('painel confere candidatos e exige confirmação antes de unir fichas',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const base={revision:1,description:'',brandId:'samsung',category:'celulares',imageUrl:'',isActive:true,overallScore:0,metaTitle:'',metaDescription:'',specs:[],offers:[],highlights:[]};
 let products=[{...base,id:'source',name:'Samsung Galaxy S25 256GB Preto'},{...base,id:'target',name:'Smartphone Samsung Galaxy S25 256 GB Preto'}];
 const submitted:Record<string,unknown>[]=[];
 await page.route('**/api/auth/session',route=>route.fulfill({json:{enabled:true,user:{uid:'fixture',displayName:'Administrador',email:'fixture@example.test',photoURL:null}}}));
 await page.route('**/api/admin/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path.endsWith('/session'))return route.fulfill({json:{access:{role:'administrator',permissions:['products.view','products.edit','products.delete','import.manage']}}});
  if(path.endsWith('/products'))return route.fulfill({json:{products,brands:[{id:'samsung',name:'Samsung',slug:'samsung'}],stores:[],categories:[{id:'celulares',name:'Celulares'}],homeLimit:11}});
  if(path.endsWith('/dashboard'))return route.fulfill({json:{users:null,total:products.length,active:products.length,noImage:products.length,noPrice:products.length,productViews:0,comparisonViews:0,reactions:0,offers:0,audit:[]}});
  if(path.endsWith('/awin'))return route.fulfill({json:{configured:false,publisherId:null,programmes:[]}});
  if(path.endsWith('/catalog-search')){
   if(request.method()==='GET')return route.fulfill({json:{configured:true,ready:true,indexed:2}});
   const body=request.postDataJSON();submitted.push(body);
   if(body.action==='batch')return route.fulfill({json:{processed:2,results:products.map((p,i)=>({id:p.id,name:p.name,candidates:[{id:products[1-i].id,name:products[1-i].name,decision:{relation:'same',reasons:['GTIN válido idêntico'],conflicts:[],missing:[]}}]}))}});
   if(body.action==='candidates')return route.fulfill({json:{available:true,candidates:[{id:'target',name:products[1].name,decision:{relation:'same',reasons:['GTIN válido idêntico'],conflicts:[],missing:[]}},{id:'variant',name:'Samsung Galaxy S25 128 GB Preto',decision:{relation:'different',reasons:[],conflicts:['Atributo divergente: storage'],missing:[]}}]}});
   if(body.action==='preview')return route.fulfill({json:{sourceId:'source',targetId:'target',sourceName:products[0].name,targetName:products[1].name,sourceRevision:1,targetRevision:1,decision:{relation:'same',reasons:[],conflicts:[],missing:[]},specConflicts:[],canMerge:true,sourceOffers:1,targetOffers:1}});
   if(body.action==='merge'){expect(body.confirmed).toBe(true);products=products.filter(p=>p.id!=='source');return route.fulfill({json:{id:'target',sourceId:'source',mergeId:'fixture',offers:2}});}
  }
  return route.fulfill({status:400,json:{error:'Operação não simulada.'}});
 });
 await page.goto('/admin?secao=integrations',{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('heading',{name:'Busca e união de produtos'})).toBeVisible();
 await page.getByRole('button',{name:'Analisar catálogo completo'}).click();
 await expect(page.getByText(/2\/2 produtos analisados · Concluído · 1 possíveis duplicidades/)).toBeVisible();
 await expect(page.getByRole('button',{name:'Revisar este par'})).toHaveCount(1);
 expect(submitted.some(item=>item.action==='merge')).toBe(false);
 await page.getByRole('combobox',{name:'Produto para conferir'}).fill('Galaxy');
 await page.getByRole('option',{name:'Samsung Galaxy S25 256GB Preto',exact:true}).click();
 await page.getByRole('button',{name:'Encontrar fichas relacionadas'}).click();
 await expect(page.getByText('Variante ou produto diferente',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Conferir união nesta ficha'})).toHaveCount(1);
 await page.getByRole('button',{name:'Conferir união nesta ficha'}).click();
 await expect(page.getByRole('button',{name:'Unir fichas conferidas'})).toBeDisabled();
 await page.getByRole('checkbox',{name:/Conferi modelo, capacidade, cor, voltagem/}).check();
 await expect(page.getByRole('button',{name:'Unir fichas conferidas'})).toBeEnabled();
 await page.setViewportSize({width:390,height:900});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/catalog-search-review-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Unir fichas conferidas'}).click();
 await expect(page.getByText('Fichas unidas. Ofertas e histórico preservados.',{exact:true})).toBeVisible();
 expect(submitted.find(item=>item.action==='merge')).toMatchObject({sourceId:'source',targetId:'target',sourceRevision:1,targetRevision:1,confirmed:true});
 expect(errors).toEqual([]);
});
