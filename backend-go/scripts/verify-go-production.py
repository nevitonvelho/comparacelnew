#!/usr/bin/env python3
"""Verify the live Go cutover without changing any product or account."""
import base64
import hashlib
import http.cookiejar
import json
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile

STATE = Path('/var/lib/comparacel-go/cutover-20261101')
FINAL = Path('/var/lib/comparacel-go/rehearsal-final-20261101')
SHARED = Path('/var/www/comparacel-go/shared/candidate-20261031')
RELEASE = Path('/var/www/comparacel-go/releases/20261031-go-candidate')
BASE = 'https://api.comparacel.com.br'

def verify():
    env = dict((key, json.loads(value).replace('$$', '$')) for key, value in
               (line.split('=', 1) for line in (SHARED/'api.env').read_text().splitlines() if '=' in line))
    token = env['FRONTEND_SERVICE_TOKEN']
    def call(action, data):
        request = urllib.request.Request(BASE+'/api/v1/internal/'+action, data=json.dumps(data).encode(),
            headers={'Authorization': 'Bearer '+token, 'Content-Type': 'application/json'})
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    with urllib.request.urlopen(BASE+'/', timeout=15) as response:
        assert json.load(response)['service'] == 'Comparacel API'
    products = call('count', {'collection': 'products'})['count']
    expected = json.loads((STATE/'final-snapshot.json').read_text())['counts']['products']
    assert products >= expected
    for url in ['https://comparacel.com.br/', 'https://gerencia.comparacel.com.br/painel/entrar']:
        with urllib.request.urlopen(url, timeout=30) as response:
            assert response.status == 200 and b'<html' in response.read().lower()
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None
    opener = urllib.request.build_opener(NoRedirect, urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    login_url = 'https://gerencia.comparacel.com.br/painel/google'
    cookies = []
    for _ in range(5):
        try:
            opener.open(login_url, timeout=15)
            raise RuntimeError('Google start did not redirect')
        except urllib.error.HTTPError as response:
            assert response.code == 302
            cookies.extend(response.headers.get_all('Set-Cookie') or [])
            target = urllib.parse.urlsplit(response.headers['Location'])
            if target.hostname == 'accounts.google.com':
                query = urllib.parse.parse_qs(target.query)
                assert query['client_id'] == [env['GOOGLE_CLIENT_ID']]
                assert query['redirect_uri'] == [env['GOOGLE_REDIRECT_URI']]
                break
            assert target.scheme == 'https' and target.hostname in ['api.comparacel.com.br', 'gerencia.comparacel.com.br', 'comparacel.com.br']
            login_url = response.headers['Location']
    else:
        raise RuntimeError('Google start redirect chain incomplete')
    cookie_headers = ' '.join(cookies).lower()
    assert 'httponly' in cookie_headers and 'secure' in cookie_headers
    choices = call('query', {'collection': 'products', 'limit': 50, 'filters': [{'field': 'isActive', 'operator': '==', 'value': True}]})['documents']
    product = next(d['data'] for d in choices if d['data'].get('slug') and not d['data'].get('mergedInto') and
                   any(o.get('is_available') is True and o.get('priceCents', 0) > 0 for o in d['data'].get('offers', [])))
    with urllib.request.urlopen('https://comparacel.com.br/produto/'+urllib.parse.quote(product['slug'], safe=''), timeout=30) as response:
        assert response.status == 200 and b'application/ld+json' in response.read()
    types = set()
    def media_records():
        metadata = FINAL/'snapshot/firebase_storage_objects.ndjson'
        if metadata.exists():
            with metadata.open('rb') as stream:
                yield from stream
        else:
            with zipfile.ZipFile(FINAL/'source.zip') as archive:
                with archive.open('firebase_storage_objects.ndjson') as stream:
                    yield from stream
    for line in media_records():
        cells = json.loads(line)['cells']
        def text(key):
            return base64.b64decode(cells[key]).decode() if cells.get(key) is not None else None
        size, mime = int(text('size_bytes')), text('content_type')
        if not 16 <= size <= 200000 or mime not in ['image/jpeg', 'image/png', 'image/webp'] or mime in types:
            continue
        url = BASE+'/api/v1/media/'+text('object_hash')
        with urllib.request.urlopen(url, timeout=15) as response:
            body = response.read()
            assert len(body) == size and hashlib.sha256(body).hexdigest() == text('sha256')
        with urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=15) as response:
            assert response.read() == b'' and int(response.headers['Content-Length']) == size
        with urllib.request.urlopen(urllib.request.Request(url, headers={'Range': 'bytes=0-15'}), timeout=15) as response:
            assert response.status == 206 and response.read() == body[:16]
        types.add(mime)
        if len(types) == 3:
            break
    assert len(types) == 3
    # An isolated, temporary document verifies actual writes and the cache outbox.
    # No product, account, price or existing document is edited.
    path = 'migrationChecks/go-cutover-'+uuid.uuid4().hex
    created = False
    try:
        call('commit', {'writes': [{'path': path, 'operation': 'create', 'data': {'verified': True}}]})
        created = True
        document = call('get', {'paths': [path]})['documents'][0]
        assert document['data'] == {'verified': True} and len(document['version']) == 64
        call('commit', {'writes': [{'path': path, 'operation': 'delete'}], 'checks': [{'path': path, 'version': document['version']}]})
        created = False
        assert call('get', {'paths': [path]})['documents'][0]['data'] is None
    finally:
        if created:
            call('commit', {'writes': [{'path': path, 'operation': 'delete'}]})
    compose = ['docker', 'compose', '--env-file', str(SHARED/'release.env'), '-f', str(RELEASE/'deploy/compose.go-only.yaml')]
    sql = "SELECT json_build_object('users',(SELECT count(*) FROM users),'googleSubjects',(SELECT count(*) FROM users WHERE google_subject IS NOT NULL),'mediaObjects',(SELECT count(*) FROM firebase_storage_objects),'pendingJobs',(SELECT count(*) FROM worker_jobs WHERE status<>'done'),'failedJobs',(SELECT count(*) FROM worker_jobs WHERE status='failed'));"
    counts = None
    for _ in range(30):
        result = subprocess.run(compose+['exec', '-T', 'postgres', 'psql', '-X', '-qAt', '-U', 'comparacel', '-d', 'comparacel_go_candidate_test', '-c', sql], capture_output=True, check=True)
        counts = json.loads(result.stdout)
        if counts['pendingJobs'] == 0:
            break
        time.sleep(2)
    assert counts['users'] == 3 and counts['googleSubjects'] == 3 and counts['mediaObjects'] >= 9318
    assert counts['pendingJobs'] == 0 and counts['failedJobs'] == 0
    assert subprocess.run(['systemctl', 'is-active', '--quiet', 'comparacel-backup.timer']).returncode != 0
    assert subprocess.run(['systemctl', 'is-active', '--quiet', 'comparacel-admin-integrations.service']).returncode != 0
    assert subprocess.run(['systemctl', 'is-active', '--quiet', 'comprarjogo-worker.service']).returncode == 0
    for name in ['comparacel-api', 'comparacel-frontend', 'comparacel-admin', 'comparacel-admin-tls-template']:
        assert 'fastcgi_pass' not in (Path('/etc/nginx/sites-available')/name).read_text()
    report = {'productionBackend': 'go', 'publicDomainsHealthy': True, 'productPageAndStructuredDataPassed': True,
              'googleLoginStartAndSecureCookiePassed': True, 'interactiveGoogleLoginNotAutomated': True,
              'products': products, 'accounts': counts['users'], 'googleSubjects': counts['googleSubjects'],
              'mediaObjects': counts['mediaObjects'], 'publicMediaGetHeadRangePassed': True,
              'temporaryWriteReadDeletePassed': True, 'temporaryCheckDocumentRemoved': True,
              'cacheOutboxDrained': True, 'periodicBackupsEnabled': False,
              'laravelPhpIngressForComparaCel': False, 'oldIntegrationServiceInactive': True,
              'otherApplicationStillActive': True, 'verifiedAt': time.time()}
    (STATE/'production-verification.json').write_text(json.dumps(report, indent=2)+'\n')
    return report

if __name__ == '__main__':
    try:
        print(json.dumps(verify()))
    except Exception as error:
        print(json.dumps({'productionVerificationPassed': False, 'errorType': type(error).__name__, 'privateValuesRedacted': True}))
        raise SystemExit(1)
