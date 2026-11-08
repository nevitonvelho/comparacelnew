import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

// Generate a reviewable replacement set. Never edits /etc/nginx or reloads a
// service. Existing callback paths/domains and TLS certificate paths are kept.
export async function prepareIngress(output,port=28082){
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid loopback port');
 const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
 const upstream=`http://127.0.0.1:${port}`;
 const proxy=`proxy_pass ${upstream};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_connect_timeout 5s;
        proxy_read_timeout 240s;
        proxy_send_timeout 240s;
        proxy_buffering off;`;
 await mkdir(output,{recursive:true,mode:0o700});
 const outputs=[];
 for(const [source,target]of [['nginx.conf','frontend.conf'],['nginx-gerencia.conf','management.conf']]){
  let text=await readFile(join(root,'deploy/hetzner',source),'utf8');let replacements=0;
  text=text.replace(/(location[^\n]*\{)([^{}]*fastcgi_pass[^{}]*)(\})/g,(_,start,body,end)=>{replacements++;return `${start}\n        ${body.includes('access_log off;')?'access_log off;\n        ':''}${proxy}\n    ${end}`;});
  if(!replacements){
   const existing=text.match(/proxy_pass http:\/\/127\.0\.0\.1:28082;/g)??[];
   if(existing.length!==({'frontend.conf':5,'management.conf':3}[target]))throw Error('Unexpected Go ingress layout');
   text=text.replaceAll('proxy_pass http://127.0.0.1:28082;',`proxy_pass ${upstream};`);
   replacements=existing.length;
  }
  text=text.replace('Laravel MVC administration and OAuth callbacks','Go MVC administration and OAuth callbacks');
  if(!replacements||/fastcgi_|php\d|index\.php/i.test(text))throw Error('Unconverted PHP ingress');
  await writeFile(join(output,target),text,{mode:0o600});outputs.push({file:target,convertedLocations:replacements});
 }
 const api=`server {
    listen 80;
    listen [::]:80;
    server_name api.comparacel.com.br;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://api.comparacel.com.br$request_uri; }
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name api.comparacel.com.br;
    http2 on;
    ssl_certificate /etc/letsencrypt/live/api.comparacel.com.br/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.comparacel.com.br/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
    server_tokens off;
    client_max_body_size 20m;
    location ~ /\\.(?!well-known).* { deny all; }
    location / {
        ${proxy}
    }
}
`;
 await writeFile(join(output,'api.conf'),api,{mode:0o600});outputs.push({file:'api.conf',goUpstream:upstream});
 const result={upstream,outputs,phpUpstreams:0,productionModified:false};
 await writeFile(join(output,'manifest.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const output=process.argv[2];if(!output)throw Error('Usage: node prepare-go-ingress.mjs PRIVATE_OUTPUT [LOOPBACK_PORT]');
 console.log(JSON.stringify(await prepareIngress(resolve(output),Number(process.argv[3]??28082))));
}
