import datetime,json,pathlib,shutil,socket,subprocess,urllib.request
run=lambda *args: subprocess.run(args,check=True)
root=pathlib.Path('/var/www/comparacel-astro')
backup=root/('before-next-removal-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
backup.mkdir(mode=0o700)
files=[]
for name in ['awin-sync.mjs','cleanup.mjs','catalog-search-sync.mjs','cleanup-runner.mjs']:
 path=pathlib.Path('/var/www/comparacel-frontend/shared')/name
 if path.exists(): files.append(path)
for name in ['comparacel-awin-sync','comparacel-cleanup','comparacel-catalog-search-sync']:
 files.append(pathlib.Path('/etc/systemd/system')/(name+'.service'))
for path in files: shutil.copy2(path,backup/path.name)
state={name:{'active':subprocess.run(['systemctl','is-active','--quiet',name]).returncode==0,'enabled':subprocess.run(['systemctl','is-enabled','--quiet',name]).returncode==0} for name in ['comparacel-frontend','comparacel-page-cache-cleanup.timer']}
(backup/'state.json').write_text(json.dumps(state))
try:
 run('python3','/tmp/verify-astro-apis.py')
 for path in files:
  value=path.read_text().replace('http://127.0.0.1:3000/','https://comparacel.com.br/').replace('After=comparacel-frontend.service','After=network-online.target nginx.service').replace('WorkingDirectory=/var/www/comparacel-frontend/current','WorkingDirectory=/var/www/comparacel-astro/current/frontend-astro')
  path.write_text(value)
 run('systemctl','daemon-reload')
 run('systemctl','disable','--now','comparacel-page-cache-cleanup.timer')
 run('systemctl','disable','--now','comparacel-frontend')
 with socket.socket() as connection: assert connection.connect_ex(('127.0.0.1',3000))!=0,'Next still listening'
 run('python3','/tmp/verify-astro-apis.py')
 for path in ['/','/catalogo','/celulares','/minha-conta','/blog','/robots.txt','/sitemap.xml']:
  with urllib.request.urlopen('https://comparacel.com.br'+path,timeout=120) as response: assert response.status==200,path
 print(json.dumps({'status':'passed','backup':str(backup),'next':'stopped and disabled'}))
except Exception:
 for path in files: shutil.copy2(backup/path.name,path)
 run('systemctl','daemon-reload')
 for name,value in state.items():
  if value['enabled']: run('systemctl','enable',name)
  if value['active']: run('systemctl','start',name)
 raise
