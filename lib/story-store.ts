import 'server-only';
import { getAdminDatabase } from './firebase/admin';
import { AdminError } from './admin-model';
import { validateBlogSlug } from './blog-model';
import {checkStoryPoster} from './story-media';
import { readBlogPost } from './blog-store';
import { validateStory,isPublicStory,type WebStory } from './story-model';
export async function listStories(publicOnly=true):Promise<WebStory[]>{
 const ref=getAdminDatabase().collection('webStories');const snapshot=await(publicOnly?ref.where('status','==','published').where('reviewed','==',true):ref).get();
 return snapshot.docs.map(doc=>({...doc.data(),slug:doc.id}) as WebStory).filter(story=>!publicOnly||isPublicStory(story)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export async function readStory(slug:string,publicOnly=true){validateBlogSlug(slug);const doc=await getAdminDatabase().doc(`webStories/${slug}`).get();const value=doc.data();const story=value?{...value,slug} as WebStory:null;return story&&(!publicOnly||isPublicStory(story))?story:null;}
export async function saveStory(input:unknown,actor:{uid:string;email?:string}){
 const story=validateStory(input),article=await readBlogPost(story.articleSlug,false);if(!article)throw new AdminError('Artigo de origem não encontrado.');
 if(story.status==='published'&&!(await readBlogPost(story.articleSlug)))throw new AdminError('Publique o artigo de origem antes do story.');
 if(story.status==='published')await checkStoryPoster(story.posterUrl);
 if(story.slides.some(s=>s.productId&&!article.productIds.includes(s.productId)))throw new AdminError('Use somente produtos do artigo de origem.');
 const db=getAdminDatabase();return db.runTransaction(async tx=>{const ref=db.doc(`webStories/${story.slug}`),previous=(await tx.get(ref)).data() as WebStory|undefined;
 if(previous?previous.revision!==story.revision:story.revision!==0)throw new AdminError('Este story foi alterado ou a URL já existe. Reabra antes de salvar.',409);
 const now=new Date().toISOString();const result:WebStory={...story,createdAt:previous?.createdAt||now,updatedAt:now,publishAt:story.status==='published'?previous?.publishAt||now:'',revision:story.revision+1};tx.set(ref,result);tx.set(db.collection('adminAudit').doc(),{action:'story.update',name:story.title,actorUid:actor.uid,actorEmail:actor.email||'',createdAt:now});return result;});
}
