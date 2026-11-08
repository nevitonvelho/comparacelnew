import {ServerRequest,ServerResponse} from '@/lib/http';
import {requireAdministrator,readAdminJson,adminFailure,adminHeaders} from '@/lib/admin-api';
import {readBlogPost} from '@/lib/blog-store';
import {readBlogProducts} from '@/lib/blog-products';
import {generateStory} from '@/lib/openai-stories';
import {getAdminDatabase} from '@/lib/firebase/admin';
import {AdminError} from '@/lib/admin-model';
export async function POST(request:ServerRequest){try{const actor=await requireAdministrator(request,'blog.manage'),input=await readAdminJson(request);const article=await readBlogPost(input.articleSlug);if(!article)throw new AdminError('Escolha um artigo publicado e revisado.');
 const db=getAdminDatabase();await db.runTransaction(async tx=>{const ref=db.collection('adminStoryLimits').doc(actor.uid),data=(await tx.get(ref)).data(),now=Date.now(),day=new Date(now).toISOString().slice(0,10),count=data?.day===day?Number(data.count)||0:0;if(Number(data?.lastAt)>now-30000||count>=50)throw new AdminError('Aguarde 30 segundos entre gerações. Limite diário de 50 stories.',429);tx.set(ref,{day,count:count+1,lastAt:now});});
 return ServerResponse.json(await generateStory(article,await readBlogProducts(article.productIds)),{headers:adminHeaders});}catch(e){return adminFailure(e);}}
