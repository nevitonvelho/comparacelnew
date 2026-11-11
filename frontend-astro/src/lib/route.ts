import { readPage, readCategoryPage, unavailable, type Page } from './pages';
export async function resolvePage(url: URL, category?: string, number?: string): Promise<Page> {
  try { return category ? await readCategoryPage(category, number, url.searchParams) : await readPage(url); }
  catch (error) {
    console.error('Public page read failed', error instanceof Error ? error.name : 'UnknownError');
    return unavailable();
  }
}
