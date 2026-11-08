import type { APIRoute } from 'astro';
import { handleApi } from '../../lib/api-router';
export const ALL: APIRoute = ({ request }) => handleApi(request);
