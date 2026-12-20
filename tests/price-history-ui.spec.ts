import {test,expect} from "@playwright/test";
import {createRequire} from "node:module";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
const root=process.cwd();const fixture=path.join(root,"test-results","price-history-fixture");let bundle:string;let css:string;
test.beforeAll(async () => {
  await mkdir(fixture, { recursive: true });
  const loadPackage = createRequire(path.join(root, "package.json"));
  const { build } = await import(loadPackage.resolve("./frontend-astro/node_modules/vite/dist/node/index.js"));
  await writeFile(path.join(fixture, "entry.jsx"), `import {createRoot} from 'react-dom/client';import PriceHistory from ${JSON.stringify(path.join(root, "frontend-astro/src/ui/PriceHistory.tsx"))};const now=Date.now();const points=Array.from({length:8},(_,index)=>({date:new Date(now-index*2*86400000).toISOString(),price:100+index,storeId:'a'}));points.push({date:points[0].date,price:200,storeId:'b'},{date:new Date(now-100*86400000).toISOString(),price:500,storeId:'b'});createRoot(document.getElementById('root')).render(<PriceHistory now={now} points={new URLSearchParams(location.search).has('empty')?[]:points} currentPrice={90} stores={[{id:'a',name:'Amazon'},{id:'b',name:'Mercado Livre'}]} />);`);
  const output = await build({
    configFile: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    esbuild: { jsx: 'automatic' },
    root: path.join(root,"frontend-astro"),
    resolve: { alias: { "@": root }, dedupe: ["react", "react-dom"] },
    build: { write: false, minify: false, lib: { entry: path.join(fixture, "entry.jsx"), name: "PriceHistoryFixture", formats: ["iife"] } },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (!("output" in result)) throw new Error("Expected a built chart fixture");
  bundle = result.output.filter((item: { type: string }) => item.type === "chunk").map((item: { code: string }) => item.code).join("\n");
  await writeFile(path.join(fixture,"bundle.js"),bundle);
  css = await readFile(path.join(root, "frontend-astro/src/styles/site.css"), "utf8");
});

test("unified history shows one curve, real daily averages and keyboard details on desktop and mobile",async({page})=>{
 await page.route("http://price-fixture.test/**",route=>route.request().url().endsWith(".js")?route.fulfill({contentType:"text/javascript; charset=utf-8",body:bundle}):route.fulfill({contentType:"text/html",body:`<style>:root{--font-roboto:Arial}</style><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><main class="product-page material-page" style="max-width:1100px;margin:auto;padding:16px"><div id="root"></div></main><script src="/bundle.js"></script>`}));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});await page.goto("http://price-fixture.test/",{waitUntil:"domcontentloaded"});
  const chart=page.getByRole("slider");
  await expect(page.locator(".c-line")).toHaveCount(1);
  await expect(chart).toHaveAttribute("aria-valuemax","7");
  await expect(page.getByText("Abaixo da média de 30 dias",{exact:true})).toBeVisible();
  await chart.press("Home");
  await expect(page.locator(".chart-now")).toContainText("Amazon");
  await chart.press("End");await expect(page.locator(".chart-now")).toContainText("100,00");
  await page.getByText("1 ano",{exact:true}).click();
  await expect(chart).toHaveAttribute("aria-valuemax","8");
  await page.getByText("40 dias",{exact:true}).click();
  await page.getByText("Como analisamos os preços?",{exact:true}).click();
  await expect(page.locator(".fold dl > div").filter({hasText:"Média em 30 dias"})).toContainText("103,50");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`test-results/price-history-${width}.png`,fullPage:true});
 }
 await page.goto('http://price-fixture.test/?empty',{waitUntil:'domcontentloaded'});
 await expect(page.getByText('Sem registros neste período.',{exact:true})).toBeVisible();
 await expect(page.locator('.plot')).toHaveCount(0);
});
