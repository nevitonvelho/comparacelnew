import { ServerRequest, ServerResponse } from '@/lib/http';
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from '@/lib/admin-api';
import { AdminError } from '@/lib/admin-model';
import { findBlogProducts, readBlogProducts, blogProductPreview, blogProductCategories, browseBlogProducts } from '@/lib/blog-products';
export async function POST(request: ServerRequest) {
  try {
    await requireAdministrator(request, 'blog.manage');
    const input = await readAdminJson(request);
    if (input.action === 'categories') return ServerResponse.json({ categories: await blogProductCategories() }, { headers: adminHeaders });
    if (input.action === 'browse') {
      const category = input.category ?? '', query = input.query ?? '';
      if (typeof category !== 'string' || category.length > 100 || category && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) || typeof query !== 'string' || query.length > 120) throw new AdminError('Informe uma categoria e uma busca de até 120 caracteres.');
      if (!category && query.trim().length < 2) throw new AdminError('Escolha uma categoria ou digite pelo menos dois caracteres.');
      return ServerResponse.json({ products: (await browseBlogProducts(category, query.trim())).map(blogProductPreview) }, { headers: adminHeaders });
    }
    if (input.productIds !== undefined) {
      if (!Array.isArray(input.productIds) || input.productIds.length > 8 || input.productIds.some((id: unknown) => typeof id !== 'string' || !/^[a-z0-9-]{1,400}$/.test(id))) throw new AdminError('Selecione até oito produtos válidos.');
      return ServerResponse.json({ products: (await readBlogProducts([...new Set<string>(input.productIds)])).map(blogProductPreview) }, { headers: adminHeaders });
    }
    if (typeof input.topic !== 'string' || !input.topic.trim() || input.topic.length > 1000 || input.keyword !== undefined && (typeof input.keyword !== 'string' || input.keyword.length > 120)) throw new AdminError('Informe o assunto e uma palavra-chave de até 120 caracteres.');
    const result = await findBlogProducts(input.topic, input.keyword || '');
    return ServerResponse.json({ query: result.query, products: result.products.map(blogProductPreview) }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
