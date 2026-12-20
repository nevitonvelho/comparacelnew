import { cp, mkdir, rm } from 'node:fs/promises';
// Shared public assets keep their existing URLs in Astro and Svelte.
const destination = new URL('../public/', import.meta.url);
await mkdir(destination, { recursive: true });
await cp(new URL('../../public/', import.meta.url), destination, { recursive: true });
// /grupo is now a page of the site (src/pages/grupo.astro). A leftover static copy would hide it.
await rm(new URL('./grupo/', destination), { recursive: true, force: true });
