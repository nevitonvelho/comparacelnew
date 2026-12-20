import { load } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { safeBlogUrl, type BlogContentBlock, type BlogListItem } from './blog-model';
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
function references(value: string) {
 const pattern = /\[([^\]\r\n]+)\]\((https:\/\/(?:[^\s<>()[\]]|\([^\s<>()[\]]*\))+)\)/g;
 let result='',cursor=0;
 for(const match of value.matchAll(pattern)){if(!safeBlogUrl(match[2]))continue;result+=escape(value.slice(cursor,match.index))+`<a href="${escape(match[2])}" rel="noopener noreferrer nofollow">${escape(match[1])}</a>`;cursor=match.index!+match[0].length;}
 return result+escape(value.slice(cursor));
}
export function renderBlogInline(value: string) {
 function render(node: AnyNode, inLink=false): string {
  if(node.type==='text')return inLink?escape(node.data):references(node.data);
  if(node.type!=='tag')return '';
  const children=node.children.map(child=>render(child,inLink||node.name==='a')).join('');
  if(['b','strong','i','em'].includes(node.name))return `<${node.name}>${children}</${node.name}>`;
  if(node.name==='br')return '<br>';
  const href=node.attribs.href||'';
  if(node.name==='a'&&(safeBlogUrl(href)||/^\/(?!\/)/.test(href)&&!/[\\\s]/.test(href)))return href.startsWith('/')?`<a href="${escape(href)}">${children}</a>`:`<a href="${escape(href)}" rel="noopener noreferrer nofollow">${children}</a>`;
  return children;
 }
 return load(value,{},false).root().contents().toArray().map(node=>render(node)).join('');
}
function list(items: BlogListItem[], ordered: boolean): string {const tag=ordered?'ol':'ul';return `<${tag}>`+items.map(item=>`<li>${renderBlogInline(item.content)}${item.items.length?list(item.items,ordered):''}</li>`).join('')+`</${tag}>`;}
export function renderBlogContent(text: string, blocks?: BlogContentBlock[]) {
 if(!blocks?.length)return text.split(/\n\s*\n/).filter(Boolean).map(p=>`<p>${references(p)}</p>`).join('');
 return blocks.map(block=>{
  if(block.type==='paragraph')return `<p>${renderBlogInline(block.data.text)}</p>`;
  if(block.type==='header'){const tag=block.data.level===4?'h4':'h3';return `<${tag}>${renderBlogInline(block.data.text)}</${tag}>`;}
  if(block.type==='quote')return `<blockquote><p>${renderBlogInline(block.data.text)}</p>${block.data.caption?`<cite>${renderBlogInline(block.data.caption)}</cite>`:''}</blockquote>`;
  if(block.type==='list')return list(block.data.items,block.data.style==='ordered');
  return '';
 }).join('');
}
