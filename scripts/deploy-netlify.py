import concurrent.futures
import hashlib
import json
import pathlib
import urllib.parse
import urllib.request

root = pathlib.Path(__file__).resolve().parent.parent
site_id = json.loads((root / '.netlify/state.json').read_text())['siteId']
config = json.loads((pathlib.Path.home() / 'Library/Preferences/netlify/config.json').read_text())
token = config['users'][config['userId']]['auth']['token']
api = 'https://api.netlify.com/api/v1'


def request(path, data=None, method='GET', content_type='application/json'):
    req = urllib.request.Request(api + path, data=data, method=method, headers={
        'Authorization': 'Bearer ' + token,
        'Content-Type': content_type
    })
    with urllib.request.urlopen(req, timeout=120) as response:
        body = response.read()
        return json.loads(body) if body else None


files = {}
by_digest = {}
for path in (root / 'dist/client').rglob('*'):
    if not path.is_file():
        continue
    digest = hashlib.sha1(path.read_bytes()).hexdigest()
    files['/' + path.relative_to(root / 'dist/client').as_posix()] = digest
    by_digest[digest] = path

functions = json.loads((root / '.netlify/functions-prepared/manifest.json').read_text())
payload = {
    'files': files,
    'functions': {name: entry['sha256'] for name, entry in functions.items()},
    'function_schedules': [{'name': name, 'cron': entry['schedule']} for name, entry in functions.items() if entry.get('schedule')],
    'title': 'Setlist previews, inline singers, persistent catalog cache and costume statistics'
}
deploy = request('/sites/' + site_id + '/deploys', json.dumps(payload).encode(), 'POST')
receipt_path = root / 'data/performances/private/automation-deploy.json'
receipt = {key: deploy.get(key) for key in ['id', 'state', 'deploy_ssl_url', 'ssl_url']}
receipt['function_schedules'] = payload['function_schedules']
receipt_path.write_text(json.dumps(receipt, indent=2))
print(json.dumps(receipt), flush=True)

for name, entry in functions.items():
    if entry['sha256'] not in deploy.get('required_functions', []):
        continue
    params = urllib.parse.urlencode({'runtime': 'js', 'invocation_mode': entry['invocationMode']})
    request('/deploys/' + deploy['id'] + '/functions/' + name + '?' + params,
            (root / entry['path']).read_bytes(), 'PUT', 'application/octet-stream')
    print('Uploaded function ' + name, flush=True)

required = deploy.get('required', [])


def upload(digest):
    path = by_digest[digest]
    relative = '/' + path.relative_to(root / 'dist/client').as_posix()
    request('/deploys/' + deploy['id'] + '/files' + urllib.parse.quote(relative, safe='/'),
            path.read_bytes(), 'PUT', 'application/octet-stream')


with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    for index, _ in enumerate(pool.map(upload, required), 1):
        if index % 50 == 0:
            print('Uploaded files ' + str(index) + '/' + str(len(required)), flush=True)

result = request('/deploys/' + deploy['id'])
receipt.update({key: result.get(key) for key in ['state', 'published_at', 'error_message']})
receipt_path.write_text(json.dumps(receipt, indent=2))
print(json.dumps(receipt), flush=True)
