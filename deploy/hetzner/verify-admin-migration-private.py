#!/usr/bin/env python3
import json,subprocess,sys,time,urllib.request,urllib.error,hashlib
api_release,phase=sys.argv[1:]
php=r'''require $argv[1].'/vendor/autoload.php'; $v=Dotenv\Dotenv::createArrayBacked('/var/www/comparacel-frontend/shared','production.env')->safeLoad();echo json_encode(['service'=>$v['ADMIN_SERVICE_TOKEN'],'cache'=>$v['ADMIN_CACHE_TOKEN']]);'''
settings=json.loads(subprocess.check_output(['php','-r',php,api_release]))
def request(url,method='GET',headers=None):
    req=urllib.request.Request(url,data=b'{}' if method=='POST' else None,headers=headers or {},method=method)
    try:
        with urllib.request.urlopen(req,timeout=20) as response:return response.status,response.read()
    except urllib.error.HTTPError as error:return error.code,error.read()
def ready(url,headers=None):
    for attempt in range(20):
        try:
            status,body=request(url,headers=headers)
            if status==200:return body
        except (OSError,TimeoutError):pass
        time.sleep(1)
    raise RuntimeError('Service health check failed: '+url)
ready('http://127.0.0.1:3011/health',{'X-Admin-Service':'Bearer '+settings['service']})
assert request('http://127.0.0.1:3011/health')[0]==401
ready('http://127.0.0.1:3199/')
assert request('http://127.0.0.1:3199/api/internal/catalog-cache','POST')[0]==401
assert request('http://127.0.0.1:3199/api/internal/catalog-cache','POST',{'Authorization':'Bearer '+settings['cache']})[0]==200
assert request('http://127.0.0.1:3011/api/admin/blog',headers={'X-Admin-Service':'Bearer '+settings['service']})[0]==401
status,zip_bytes=request('http://127.0.0.1:3199/extensions/comparacel-collector.zip')
assert status==200 and hashlib.sha256(zip_bytes).hexdigest()=='70b5333dd33cf6e21cc78aa629be2e14fb77723c5a5b132598595d98294fdd5e'
if phase=='final':
    ready('http://127.0.0.1:3000/')
    assert request('http://127.0.0.1:3000/api/internal/catalog-cache','POST',{'Authorization':'Bearer '+settings['cache']})[0]==200
    assert request('http://127.0.0.1:3000/api/extension/import','POST',{'Content-Type':'application/json'})[0]==401
print('Private service authentication, public cache and extension checks passed ('+phase+').')
