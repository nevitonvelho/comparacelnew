import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=ts.transpileModule(await readFile('lib/blog-pagination.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {paginateBlogPosts,blogArchiveHref}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const posts=Array.from({length:15},(_,index)=>({slug:`post-${index}`,category:index%2?'Casa':'Tecnologia'}));
test('latest post is featured once and all older posts remain reachable through pagination',()=>{
 const first=paginateBlogPosts(posts),second=paginateBlogPosts(posts,'2'),third=paginateBlogPosts(posts,'3');
 assert.equal(first.featured.slug,'post-0');assert.equal(first.posts.length,6);assert.equal(first.totalPages,3);
 assert.equal(second.featured,undefined);assert.equal(second.posts[0].slug,'post-7');
 assert.deepEqual([first.featured,...first.posts,...second.posts,...third.posts].map(p=>p.slug),posts.map(p=>p.slug));
 assert.equal(paginateBlogPosts(posts,'4').valid,false);
});
test('two published posts show a latest feature and the older article below it',()=>{
 const result=paginateBlogPosts(posts.slice(0,2));assert.equal(result.featured.slug,'post-0');assert.deepEqual(result.posts.map(p=>p.slug),['post-1']);assert.equal(result.totalPages,1);
});
test('category pagination includes its newest post and keeps the category in navigation',()=>{
 const first=paginateBlogPosts(posts,'1','Casa'),second=paginateBlogPosts(posts,'2','Casa');
 assert.equal(first.featured,undefined);assert.equal(first.posts.length,6);assert.equal(second.posts.length,1);
 assert([...first.posts,...second.posts].every(post=>post.category==='Casa'));
 assert.equal(blogArchiveHref(2,'Casa'),'/blog?categoria=Casa&pagina=2');assert.equal(blogArchiveHref(1),'/blog');
 for(const value of ['0','-1','foo','1.5'])assert.equal(paginateBlogPosts(posts,value).page,1);
});
