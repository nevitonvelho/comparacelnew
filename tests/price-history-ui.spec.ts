import {test,expect} from "@playwright/test";
import {createRequire} from "node:module";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
const root=process.cwd();const fixture=path.join(root,"test-results","price-history-fixture");let bundle:string;let css:string;
test.beforeAll(async () => {
  await mkdir(fixture, { recursive: true });
  const loadPackage = createRequire(path.join(root, "package.json"));
  const { build } = await import(loadPackage.resolve("./frontend-astro/node_modules/vite/dist/node/index.js"));
  const { svelte } = await import(loadPackage.resolve("./frontend-astro/node_modules/@sveltejs/vite-plugin-svelte/src/index.js"));
  await writeFile(path.join(fixture, "entry.js"), `import {mount} from 'svelte';import PriceHistoryChart from ${JSON.stringify(path.join(root, "frontend-astro/src/components/svelte/PriceHistory.svelte"))};const now=Date.now();const points=Array.from({length:8},(_,index)=>({date:new Date(now-index*2*86400000).toISOString(),price:100+index,storeId:'a'}));points.push({date:points[0].date,price:200,storeId:'b'},{date:new Date(now-100*86400000).toISOString(),price:500,storeId:'b'});mount(PriceHistoryChart,{target:document.getElementById('root'),props:{points:new URLSearchParams(location.search).has('empty')?[]:points,currentPrice:90,stores:[{id:'a',name:'Amazon'},{id:'b',name:'Mercado Livre'}]}});`);
  const output = await build({
    configFile: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [svelte()],
    root: path.join(root,"frontend-astro"),
    resolve: { alias: { "@": root }, dedupe: ["svelte"] },
    build: { write: false, minify: false, lib: { entry: path.join(fixture, "entry.js"), name: "PriceHistoryFixture", formats: ["iife"] } },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (!("output" in result)) throw new Error("Expected a built chart fixture");
  bundle = result.output.filter((item: { type: string }) => item.type === "chunk").map((item: { code: string }) => item.code).join("\n");
  await writeFile(path.join(fixture,"svelte-bundle.js"),bundle);
  css = await readFile(path.join(root, "frontend-astro/src/styles/svelte-pages.css"), "utf8");
});

test("unified history shows one curve, real daily averages and keyboard details on desktop and mobile",async({page})=>{
 await page.route("http://price-fixture.test/**",route=>route.request().url().endsWith(".js")?route.fulfill({contentType:"text/javascript; charset=utf-8",body:bundle}):route.fulfill({contentType:"text/html",body:`<style>:root{--font-roboto:Arial}</style><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><main class="product-page material-page" style="max-width:1100px;margin:auto;padding:16px"><div id="root"></div></main><script src="/bundle.js"></script>`}));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});await page.goto("http://price-fixture.test/",{waitUntil:"domcontentloaded"});
  await expect(page.locator("svg polyline")).toHaveCount(1);
  await expect(page.locator(".history-data-point")).toHaveCount(8);
  await expect(page.getByText("O preço está abaixo da média",{exact:true})).toBeVisible();
  await page.locator(".history-plot").focus();
  await page.keyboard.press("Home");
  await expect(page.locator(".history-price-tooltip")).toContainText("Amazon");
  await page.keyboard.press("End");
  await page.getByRole('combobox',{name:'Visualização',exact:true}).selectOption('all');
  await expect(page.locator('.history-data-point')).toHaveCount(9);
  await page.getByRole('button',{name:'1 ano',exact:true}).click();
  await expect(page.locator('.history-data-point')).toHaveCount(10);
  await page.getByRole('button',{name:'40 dias',exact:true}).click();
  await expect(page.locator('.history-data-point')).toHaveCount(9);
  await page.getByText('Como analisamos os preços?',{exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(".price-intelligence-grid > div").filter({hasText:"Média em 30 dias"})).toContainText("103,50");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByText('Como analisamos os preços?',{exact:true}).focus();
  await page.keyboard.press('Enter');
  await page.screenshot({path:`test-results/price-history-${width}.png`,fullPage:true});
 }
 await page.goto('http://price-fixture.test/?empty',{waitUntil:'domcontentloaded'});
 await expect(page.getByText('Sem registros neste período',{exact:true})).toBeVisible();
 await expect(page.locator('.history-plot')).toHaveCount(0);
 await expect(page.getByText('Ainda sem análise de preço',{exact:true})).toBeVisible();
});
