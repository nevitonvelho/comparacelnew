import {ServerRequest,ServerResponse} from '@/lib/http';
import {requireAdministrator,readAdminJson,adminFailure,adminHeaders} from '@/lib/admin-api';
import {prepareStoryPoster} from '@/lib/story-media';
import {AdminError} from '@/lib/admin-model';
export async function POST(request:ServerRequest){try{await requireAdministrator(request,'blog.manage');const input=await readAdminJson(request);if(typeof input.imageUrl!=='string'||input.imageUrl.length>2000)throw new AdminError('Informe a imagem da capa.');return ServerResponse.json({posterUrl:await prepareStoryPoster(input.imageUrl)},{headers:adminHeaders});}catch(e){return adminFailure(e);}}
