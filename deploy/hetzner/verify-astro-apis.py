import json,urllib.request,urllib.error
origin='https://comparacel.com.br'
def check(path,status,method='GET',body=None,headers=None):
 request=urllib.request.Request(origin+path,data=body,method=method,headers=headers or {})
 try: response=urllib.request.urlopen(request,timeout=60)
 except urllib.error.HTTPError as error: response=error
 data=response.read()
 assert response.status==status,(path,response.status,data[:100])
 print(json.dumps({'path':path,'method':method,'status':response.status}))
 return response,data
check('/api/auth/session',200)
check('/api/data',405)
check('/api/data',403,'POST',b'{}',{'Origin':'https://untrusted.example','Content-Type':'application/json'})
check('/api/data',403,'POST',json.dumps({'action':'read','reference':{'type':'query','path':'users/verify-no-user/likedProducts','constraints':[]}}).encode(),{'Origin':origin,'Content-Type':'application/json'})
check('/api/admin/products',401)
check('/api/admin/products/%ZZ',400)
check('/api/internal/catalog-cache',401,'POST')
check('/api/cron/awin',401,'POST')
check('/api/cron/catalog-search',401,'POST')
check('/api/cron/cleanup-unavailable-offers',401)
check('/api/auth/session',200,'HEAD')
check('/api/data',204,'OPTIONS')
settings={}
for line in open('/var/www/comparacel-frontend/shared/production.env'):
 key,sep,value=line.strip().partition('=')
 if sep: settings[key]=value.strip('\"\'')
check('/api/internal/catalog-cache',200,'POST',headers={'Authorization':'Bearer '+settings['ADMIN_CACHE_TOKEN']})
