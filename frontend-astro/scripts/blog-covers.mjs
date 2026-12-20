// Draws the default blog covers: node frontend-astro/scripts/blog-covers.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const sharp = createRequire(new URL('../../package.json', import.meta.url))('sharp');
const out = fileURLToPath(new URL('../public/brand/capas/', import.meta.url));
const N = '#143a66', B = '#1f6be0', G = '#16b37e', L = '#dbe7f8', W = '#ffffff', M = '#b9cdea';
const r = (x, y, w, h, rx, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const c = (x, y, s, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${s}" fill="${fill}" ${extra}/>`;
const line = (d, stroke, w) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const floor = r(180, 742, 1240, 10, 5, M);
const art = {
  // Charger, cable and phone.
  'celular-e-carregador': floor + line('M500 600 C500 690 640 712 720 712 S800 742 800 640', N, 14) + r(400, 400, 200, 200, 36, W) + r(448, 340, 22, 64, 8, N) + r(530, 340, 22, 64, 8, N) + c(500, 500, 30, G)
    + r(672, 150, 296, 592, 52, N) + r(692, 170, 256, 552, 36, W) + r(770, 186, 100, 20, 10, N) + r(740, 380, 140, 74, 18, 'none', `stroke="${B}" stroke-width="10"`) + r(886, 402, 12, 30, 6, B) + r(754, 394, 72, 46, 8, G) + r(740, 500, 160, 16, 8, L) + r(740, 532, 110, 16, 8, L)
    + r(1060, 470, 170, 272, 28, B) + c(1110, 526, 26, W) + c(1110, 526, 12, N) + c(1180, 526, 26, W) + c(1180, 526, 12, N),
  // Refrigerator, washer and stove.
  'casa-e-cozinha': floor + r(300, 170, 280, 572, 30, W) + r(300, 350, 280, 8, 0, L) + r(330, 220, 16, 90, 8, N) + r(330, 400, 16, 150, 8, N) + r(470, 215, 70, 22, 11, G)
    + r(660, 400, 300, 342, 26, B) + c(810, 590, 108, W) + c(810, 590, 78, N) + line('M750 600 Q780 576 810 600 T870 600', M, 12) + r(690, 428, 90, 22, 11, W) + c(900, 439, 14, G) + c(936, 439, 10, W)
    + r(1040, 400, 280, 342, 26, N) + r(1080, 540, 200, 140, 18, M) + r(1080, 500, 200, 14, 7, W) + [1090, 1140, 1190, 1240].map(x => c(x + 15, 452, 15, W)).join('') + r(1070, 380, 90, 20, 8, G) + r(1200, 380, 90, 20, 8, G),
  // TV, console and controller.
  'eletronicos-e-games': floor + r(330, 180, 760, 440, 28, N) + r(352, 202, 716, 396, 14, B) + `<path d="M352 520 L560 360 L700 470 L830 330 L1068 520 V584 Q1068 598 1054 598 H366 Q352 598 352 584Z" fill="${N}" opacity=".35"/>` + c(920, 290, 42, W) + r(650, 620, 120, 60, 0, N) + r(560, 676, 300, 66, 14, W) + r(590, 702, 120, 12, 6, M) + c(820, 708, 10, G)
    + `<path d="M1010 600 H1270 Q1340 600 1356 690 L1370 760 Q1372 812 1326 806 Q1296 800 1262 744 H1018 Q984 800 954 806 Q908 812 910 760 L924 690 Q940 600 1010 600Z" fill="${W}"/>` + r(990, 654, 70, 20, 6, N) + r(1015, 629, 20, 70, 6, N) + c(1250, 640, 13, G) + c(1250, 690, 13, B) + c(1225, 665, 13, N) + c(1275, 665, 13, N),
  // Two product sheets side by side.
  geral: floor + [[420, W, B], [840, N, G]].map(([x, card, mark]) => { const t = card === W ? L : '#2c5588'; return r(x, 170, 340, 572, 36, card) + r(x + 36, 206, 268, 210, 22, t) + c(x + 170, 311, 58, mark) + r(x + 36, 452, 200, 20, 10, card === W ? N : W) + [510, 560, 610].map(y => r(x + 36, y, 150, 14, 7, t) + r(x + 224, y, 80, 14, 7, t)).join('') + r(x + 36, 664, 268, 44, 22, mark); }).join(''),
};
for (const [name, body] of Object.entries(art)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="${L}"/>${c(1380, 120, 260, '#e9f1fc')}${c(180, 820, 300, '#cfdff5')}${body}</svg>`;
  await sharp(Buffer.from(svg)).resize(1200, 675).webp({ quality: 88 }).toFile(`${out}${name}.webp`);
}
