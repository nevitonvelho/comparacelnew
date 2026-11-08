import 'server-only';
import sharp from 'sharp';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {fetchImportResource} from './admin-import-fetch';
export type VisualEvidence={method:'normalized_pixels_v1';similarity:number;informative:boolean};
type Fingerprint={pixels:Buffer};
let comparing=false;
const cache=new Map<string,{until:number;value:Promise<Fingerprint|null>}>();
export async function imageFingerprint(bytes:Buffer):Promise<Fingerprint>{
 const normalized=await sharp(bytes,{limitInputPixels:16000000,failOn:'warning'}).autoOrient().flatten({background:'#fff'}).trim({threshold:15}).resize(32,32,{fit:'contain',background:'#fff'}).removeAlpha().toColourspace('srgb').raw().toBuffer();
 return {pixels:normalized};
}
export async function compareFingerprints(left:Fingerprint,right:Fingerprint):Promise<VisualEvidence>{
 return new Promise((resolve,reject)=>{
  const child=spawn('/usr/bin/python3',[join(process.cwd(),'services/product-matching/compare_images.py')],{stdio:['pipe','pipe','ignore'],timeout:1500,env:{PATH:'/usr/bin:/bin',PYTHONDONTWRITEBYTECODE:'1',NODE_ENV:process.env.NODE_ENV||'production'}});
  let output='';child.stdout.on('data',chunk=>{output+=String(chunk);if(output.length>2000)child.kill();});
  child.on('error',reject);child.stdin.on('error',reject);
  child.on('close',code=>{try{if(code!==0)throw new Error('Visual comparison unavailable');const result=JSON.parse(output);if(result.method!=='normalized_pixels_v1'||!Number.isFinite(result.similarity)||result.similarity<0||result.similarity>1||typeof result.informative!=='boolean')throw new Error('Invalid visual evidence');resolve(result);}catch(error){reject(error);}});
  child.stdin.end(JSON.stringify({left:left.pixels.toString('base64'),right:right.pixels.toString('base64')}));
 });
}
async function fingerprint(url:string){
 const cached=cache.get(url);if(cached&&cached.until>Date.now())return cached.value;
 // Deduplicate simultaneous requests, cache failures briefly, and bound memory.
 if(cache.size>=500)cache.delete(cache.keys().next().value!);
 const entry={until:Date.now()+86400000,value:Promise.resolve(null) as Promise<Fingerprint|null>};
 entry.value=(async()=>{try{const file=await fetchImportResource(url,'image',4000);if(!/^image\/(jpeg|png|webp|avif)$/.test(file.contentType))return null;return await imageFingerprint(file.bytes);}catch{entry.until=Date.now()+60000;return null;}})();
 cache.set(url,entry);return entry.value;
}
export async function compareProductImages(expected:unknown,actual:unknown):Promise<VisualEvidence|null>{
 if(typeof expected!=='string'||typeof actual!=='string'||!expected||!actual||expected.length>2000||actual.length>2000)return null;
 if(comparing)return null;
 comparing=true;
 try{const [left,right]=await Promise.all([fingerprint(expected),fingerprint(actual)]);return left&&right?await compareFingerprints(left,right):null;}catch{return null;}finally{comparing=false;}
}
