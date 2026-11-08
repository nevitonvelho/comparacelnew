import {ServerRequest,ServerResponse} from '@/lib/http';
import {requireAdministrator,readAdminJson,adminFailure,adminHeaders} from '@/lib/admin-api';
import {listStories,saveStory} from '@/lib/story-store';
import {revalidatePath} from '@/lib/server-cache';
export async function GET(request:ServerRequest){try{await requireAdministrator(request,'blog.manage');return ServerResponse.json({stories:await listStories(false)},{headers:adminHeaders});}catch(e){return adminFailure(e);}}
export async function POST(request:ServerRequest){try{const actor=await requireAdministrator(request,'blog.manage');const story=await saveStory(await readAdminJson(request),actor);revalidatePath('/sitemap.xml');return ServerResponse.json({story},{headers:adminHeaders});}catch(e){return adminFailure(e);}}
