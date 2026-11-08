import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
const source = process.argv[2] || 'Logo Comparacel com Etiquetas Coloridas.png';
const brandDirectories = ['public/brand'];
for (const directory of brandDirectories) await mkdir(directory, { recursive: true });
// Preserve the supplied artwork; trim its outer white margin for use in headers.
const trimmed = await sharp(source).trim({ background: '#ffffff', threshold: 24 }).toBuffer();
const { data: logo, info } = await sharp(trimmed).resize({ width: 1280 }).webp({ quality: 94 }).toBuffer({ resolveWithObject: true });
const social = await sharp(trimmed).resize({ width: 1060, height: 440, fit: 'inside' }).png().toBuffer();
const socialImage = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#ffffff' } }).composite([{ input: social, gravity: 'centre' }]).png().toBuffer();
// A compact vector version of the two price tags keeps the new mark readable in tabs.
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="13" fill="#fff"/><g stroke="#081b30" stroke-width="3.7" stroke-linejoin="round"><path d="M7 29 24 19q4-2 7 2l7 11-14 24Q22 59 18 57L6 49q-4-2-2-6Z" fill="#0066f5"/><path d="m34 21 5-2 14 8q2 1 3 4l6 18q1 4-3 6l-14 6q-4 2-6-2L28 36q-1-3 0-6Z" fill="#ff5a14"/></g><g fill="#fff"><circle cx="25" cy="29" r="3"/><circle cx="41" cy="30" r="3"/></g><g fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"><path d="m12 41 12 6m-14 0 11 6m18-8 12-5m-9 12 12-5"/></g><g fill="none" stroke-linecap="round" stroke-width="4"><path d="m22 12-3-4m29 5 3-4" stroke="#081b30"/><path d="M35 11V5" stroke="#ff5a14"/></g></svg>`;
const appleIcon = await sharp(Buffer.from(icon)).resize(180,180).png().toBuffer();
const iconSizes = [16,32,48];
const pngs = await Promise.all(iconSizes.map(size => sharp(Buffer.from(icon)).resize(size,size).png().toBuffer()));
const header = Buffer.alloc(6 + 16 * pngs.length); header.writeUInt16LE(1,2); header.writeUInt16LE(pngs.length,4);
let offset = header.length;
for (let i=0;i<pngs.length;i++) { const start=6+i*16; header[start]=iconSizes[i]; header[start+1]=iconSizes[i]; header.writeUInt16LE(1,start+4); header.writeUInt16LE(32,start+6); header.writeUInt32LE(pngs[i].length,start+8); header.writeUInt32LE(offset,start+12); offset+=pngs[i].length; }
const ico = Buffer.concat([header,...pngs]);
for (const directory of brandDirectories) {
  await writeFile(`${directory}/comparacel-logo.webp`,logo);
  await writeFile(`${directory}/comparacel-social.png`,socialImage);
}
for (const app of ['app']) { await writeFile(`${app}/icon.svg`,icon); await writeFile(`${app}/apple-icon.png`,appleIcon); await writeFile(`${app}/favicon.ico`,ico); }
console.log(JSON.stringify({ logo: { width:info.width, height:info.height, bytes:logo.length }, social: { width:1200,height:630 }, palette: { navy:'#081b30',blue:'#0066f5',orange:'#ff5a14' } }));
