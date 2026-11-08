import { AdminError } from './admin-model';
import { safeBlogUrl, validateBlogSlug } from './blog-model';
export type StorySlide = { heading:string; body:string; imageUrl:string; imageAlt:string; productId:string; fit:'cover'|'contain' };
export type WebStory = { slug:string; articleSlug:string; title:string; description:string; author:string; posterUrl:string; coverBackground?:boolean; slides:StorySlide[]; status:'draft'|'published'; reviewed:boolean; revision:number; createdAt:string; updatedAt:string; publishAt:string };
export function validateStory(value:unknown):Omit<WebStory,'createdAt'|'updatedAt'|'publishAt'> {
  if(!value||typeof value!=='object')throw new AdminError('Story inválido.');
  const v=value as Record<string,unknown>;
  const text=(key:string,max:number,required=true)=>{const s=v[key];if(typeof s!=='string'||s.length>max||required&&!s.trim())throw new AdminError(`Confira ${key} (até ${max} caracteres).`);return s.trim();};
  const slug=validateBlogSlug(v.slug),articleSlug=validateBlogSlug(v.articleSlug);
  if(!['draft','published'].includes(String(v.status))||typeof v.reviewed!=='boolean'||!Number.isInteger(v.revision)||Number(v.revision)<0)throw new AdminError('Situação ou versão do story inválida.');
  const published=v.status==='published';
  if(published&&!v.reviewed)throw new AdminError('Revise as telas e imagens antes de publicar.');
  const posterUrl=text('posterUrl',2000,false);if(posterUrl&&!safeBlogUrl(posterUrl)||published&&!posterUrl)throw new AdminError('Prepare uma capa vertical antes de publicar.');
  if(!Array.isArray(v.slides)||v.slides.length<4||v.slides.length>12)throw new AdminError('Use entre 4 e 12 telas.');
  const slides=v.slides.map((s:StorySlide)=>{
    if(!s||typeof s.heading!=='string'||!s.heading.trim()||s.heading.length>60||typeof s.body!=='string'||!s.body.trim()||s.heading.length+s.body.length>180)throw new AdminError('Cada tela precisa de título e texto com até 180 caracteres no total.');
    if(typeof s.imageUrl!=='string'||s.imageUrl&&!safeBlogUrl(s.imageUrl)||published&&!s.imageUrl||typeof s.imageAlt!=='string'||s.imageAlt.length>250||published&&!s.imageAlt.trim())throw new AdminError('Confira as imagens e descrições de todas as telas.');
    if(typeof s.productId!=='string'||s.productId&&!/^[a-z0-9-]{1,400}$/.test(s.productId)||!['cover','contain'].includes(s.fit))throw new AdminError('Produto ou enquadramento inválido.');
    return {heading:s.heading.trim(),body:s.body.trim(),imageUrl:s.imageUrl,imageAlt:s.imageAlt.trim(),productId:s.productId,fit:s.fit};
  });
  if(v.coverBackground!==undefined&&typeof v.coverBackground!=='boolean')throw new AdminError('Confira a opção de fundo da capa.');
  return {slug,articleSlug,title:text('title',70),description:text('description',200),author:text('author',120,published),posterUrl,coverBackground:v.coverBackground!==false,slides,status:v.status as WebStory['status'],reviewed:v.reviewed,revision:Number(v.revision)};
}
export function isPublicStory(story:WebStory){return story.status==='published'&&story.reviewed&&!!story.publishAt&&Date.parse(story.publishAt)<=Date.now();}
