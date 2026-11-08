#!/usr/bin/env python3
"""Read-only acceptance checks for the public Flutter API after deployment."""
import argparse
import json
import urllib.parse
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument('--origin', default='https://comparacel.com.br')
args = parser.parse_args()
origin = args.origin.rstrip('/')
parsed = urllib.parse.urlparse(origin)
if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password:
    parser.error('Use a public HTTP(S) origin without credentials.')

def get(path):
    request = urllib.request.Request(origin + path, headers={
        'Accept': 'application/json', 'Origin': 'http://localhost:54321',
    })
    with urllib.request.urlopen(request, timeout=120) as response:
        assert response.status == 200, path
        assert response.headers.get('Access-Control-Allow-Origin') == '*', 'Missing public CORS: ' + path
        return json.load(response)

catalog = get('/api/catalog')
assert isinstance(catalog, list) and catalog, 'Public catalog is empty or invalid'
product = next((p for p in catalog if p.get('specs') and any(o.get('available') and o.get('url') and (o.get('price') or 0) > 0 for o in p.get('offers', []))), None)
assert product, 'No public product with specifications and offers was found'
detail = get('/api/mobile?' + urllib.parse.urlencode({'product': product['id']}))
assert detail.get('product', {}).get('id') == product['id'], 'The new mobile detail response is not deployed'
assert detail['product'].get('specs'), 'Product specifications are missing'
assert isinstance(detail.get('history'), list), 'History contract is invalid'
assert detail.get('historyUnavailable') is False, 'History service is unavailable'
for point in detail['history']:
    assert isinstance(point.get('price'), (int, float)) and point['price'] > 0
    assert isinstance(point.get('date'), str)
original_urls = {o.get('id'): o.get('url') for o in product['offers'] if o.get('url')}
checked = 0
for offer in detail['product'].get('offers', []):
    if offer.get('available') and offer.get('url') and (offer.get('price') or 0) > 0:
        target = urllib.parse.urlparse(offer['url'])
        assert target.scheme in ('http', 'https') and target.hostname and not target.username
        if offer.get('id') in original_urls:
            assert offer['url'] == original_urls[offer['id']], 'Affiliate URL differs between public endpoints'
        checked += 1
assert checked, 'There are no usable offers in the mobile response'
print(json.dumps({'origin': origin, 'catalogProducts': len(catalog), 'product': product['id'],
    'specifications': len(detail['product']['specs']), 'offers': checked,
    'historyPoints': len(detail['history']), 'cors': 'ok', 'result': 'passed'}, ensure_ascii=False, indent=2))
