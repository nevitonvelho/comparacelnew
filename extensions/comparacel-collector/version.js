// Versão exibida no topo, sempre a do manifest.json.
{const version=globalThis.chrome?.runtime?.getManifest?.().version,badge=document.querySelector('.header-badge');if(version&&badge)badge.textContent='Extensão · '+version;}
