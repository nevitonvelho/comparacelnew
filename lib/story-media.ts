import 'server-only';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { getAdminBucket } from './firebase/admin';
import { getDownloadURL } from './laravel-storage';
import { AdminError } from './admin-model';
async function readStoryImage(url:string){
 if(!/^https:\/\/api\.comparacel\.com\.br\/api\/v1\/media\/[a-f0-9]{64}$/.test(url)&&!url.startsWith('https://firebasestorage.googleapis.com/v0/b/comparacel.firebasestorage.app/o/'))throw new AdminError('Use uma imagem do catálogo ou uma imagem gerada no painel.');
 const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok||!/^image\/(png|jpeg|webp)/.test(response.headers.get('content-type')||''))throw new AdminError('Não foi possível carregar a imagem da capa.');
 const reader=response.body?.getReader();if(!reader)throw new AdminError('Imagem vazia.');let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8_000_000){await reader.cancel();throw new AdminError('Imagem muito grande.');}chunks.push(value);}
 return Buffer.concat(chunks);
}
export async function checkStoryPoster(url:string){
 const meta=await sharp(await readStoryImage(url),{limitInputPixels:40_000_000}).metadata();
 if(!meta.width||!meta.height||meta.width<640||meta.height<853||Math.abs(meta.width/meta.height-0.75)>0.02)throw new AdminError('Prepare a capa vertical 3:4 antes de publicar.');
}
export async function prepareStoryPoster(url:string){
 const source=await readStoryImage(url),image=sharp(source,{limitInputPixels:40_000_000}),meta=await image.metadata();
 if(!meta.width||!meta.height||meta.width/meta.height>0.85)throw new AdminError('A primeira tela usa uma foto horizontal ou quadrada. Use Gerar capa vertical com IA para criar uma composição sem faixas.');
 const bytes=await image.rotate().resize(768,1024,{fit:'cover'}).webp({quality:86}).toBuffer();
 const file=getAdminBucket().file(`products/admin/story-poster-${randomUUID()}.webp`);await file.save(bytes,{resumable:false,metadata:{contentType:'image/webp',cacheControl:'public,max-age=31536000,immutable'}});return getDownloadURL(file);
}
