import { cp, mkdir } from 'node:fs/promises';
// Shared public assets keep their existing URLs in Astro and Svelte.
const destination = new URL('../public/', import.meta.url);
await mkdir(destination, { recursive: true });
await cp(new URL('../../public/', import.meta.url), destination, { recursive: true });
