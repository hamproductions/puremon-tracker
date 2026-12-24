import argparse
import datetime
import http.server
import json
import mimetypes
import pathlib
import sqlite3
import threading
import urllib.error
import urllib.parse
import urllib.request
import picker

from build_inventory import FLASTA_MEDIA, FLASTA_PROJECT, PRIVATE, ROOT, build_inventory
from picker import apply_choices, picker_data, save_choice, save_photo

DB_PATH = PRIVATE / 'costume-backfill.sqlite'
EXPORT_PATH = PRIVATE / 'costume-image-labels.json'
IMAGE_CACHE = PRIVATE / 'costume-image-cache'
WRITE_LOCK = threading.Lock()
IMAGE_HOSTS = ['pbs.twimg.com', 'purelymonster-bromide.netlify.app', 'defapgrwvxkhuyavytld.supabase.co']


def connect():
    db = sqlite3.connect(DB_PATH, timeout=5)
    db.execute('pragma journal_mode=wal')
    return db


def initialize():
    with connect() as db:
        db.execute('create table if not exists labels (image_id text primary key, value text not null)')
        db.execute('create table if not exists state (key text primary key, value text not null)')


def saved_labels():
    with connect() as db:
        return {key: json.loads(value) for key, value in db.execute('select image_id,value from labels')}


def public_value(value):
    if isinstance(value, dict):
        return {k: public_value(v) for k, v in value.items() if not k.startswith('_')}
    if isinstance(value, list):
        return [public_value(v) for v in value]
    return value


def set_inventory(server):
    server.inventory = build_inventory()
    server.by_id = {image['id']: image for image in server.inventory['images']}
    server.media = {photo['id']: photo for image in server.inventory['images'] for photo in image['photos']}


def export_labels(inventory):
    labels = saved_labels()
    result = {'version': 1, 'updatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'images': [{**public_value(image), **labels[image['id']]} for image in inventory['images'] if image['id'] in labels], 'members': inventory['members']}
    temporary = EXPORT_PATH.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2))
    temporary.replace(EXPORT_PATH)
    return result


class ImageRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, url):
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme != 'https' or parsed.hostname not in IMAGE_HOSTS:
            raise ValueError('Unsupported image redirect')
        return super().redirect_request(request, fp, code, message, headers, url)


class Viewer(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        if args and str(args[0]).startswith(('POST', 'DELETE')):
            super().log_message(format, *args)

    def send_json(self, value, status=200, attachment=False):
        data = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if attachment:
            self.send_header('Content-Disposition', 'attachment; filename="costume-image-labels.json"')
        self.end_headers()
        self.wfile.write(data)

    def local_request(self):
        hosts = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
        origin = self.headers.get('Origin')
        return self.headers.get('Host') in hosts and (not origin or origin in {f'http://{h}' for h in hosts})

    def do_GET(self):
        if not self.local_request():
            return self.send_json({'error': 'Local requests only'}, 403)
        path = urllib.parse.urlsplit(self.path).path
        if path == '/pick':
            data = (pathlib.Path(__file__).parent / 'picker.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return self.wfile.write(data)
        if path == '/api/picker':
            data, media = picker_data(self.server.inventory)
            self.server.media.update(media)
            return self.send_json(data)
        if path == '/coverage':
            data = (PRIVATE / 'costume-coverage.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return self.wfile.write(data)
        if path == '/':
            data = (pathlib.Path(__file__).parent / 'index.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return self.wfile.write(data)
        if path == '/api/inventory':
            with connect() as db:
                row = db.execute("select value from state where key='cursor'").fetchone()
            images = public_value(self.server.inventory['images'])
            for image in images:
                for photo in image['photos']:
                    photo['url'] = '/media/' + photo['id']
                image['url'] = image['photos'][0]['url']
            return self.send_json({**self.server.inventory, 'images': images, 'labels': saved_labels(), 'cursor': row[0] if row else None})
        if path == '/api/export':
            with WRITE_LOCK:
                return self.send_json(export_labels(self.server.inventory), attachment=True)
        if path.startswith('/media/'):
            image = self.server.media.get(path.removeprefix('/media/'))
            if not image:
                return self.send_json({'error': 'Image not found'}, 404)
            try:
                local = pathlib.Path(image['_local']) if image.get('_local') else None
                if not local:
                    IMAGE_CACHE.mkdir(parents=True, exist_ok=True)
                    local = IMAGE_CACHE / image['id']
                    if not local.exists():
                        parsed = urllib.parse.urlsplit(image['url'])
                        if parsed.scheme != 'https' or parsed.hostname not in IMAGE_HOSTS:
                            raise ValueError('Unsupported image source')
                        opener = urllib.request.build_opener(ImageRedirect())
                        with opener.open(image['url'], timeout=15) as response:
                            if not response.headers.get('Content-Type', '').startswith('image/'):
                                raise ValueError('Source did not return an image')
                            data = response.read(15_000_001)
                            if len(data) > 15_000_000:
                                raise ValueError('Image is too large')
                        local.write_bytes(data)
                resolved = local.resolve()
                extra_paths = {pathlib.Path(photo['_local']).resolve() for photo in picker.archive_photos() if photo.get('_local')}
                if resolved not in extra_paths and not any(resolved.is_relative_to(base.resolve()) for base in [ROOT / 'data', FLASTA_MEDIA / 'ayumi_momose_', FLASTA_MEDIA / 'purelymonster', FLASTA_PROJECT / 'public/images/activity']):
                    raise ValueError('Unsupported local image')
                data = resolved.read_bytes()
                content_type = mimetypes.guess_type(image.get('_local') or urllib.parse.urlsplit(image['url']).path)[0] or 'image/jpeg'
                self.send_response(200)
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', str(len(data)))
                self.send_header('Cache-Control', 'private, max-age=86400')
                self.end_headers()
                return self.wfile.write(data)
            except (ValueError, OSError, urllib.error.URLError) as error:
                return self.send_json({'error': str(error)}, 502)
        return self.send_json({'error': 'Not found'}, 404)

    def do_POST(self):
        if not self.local_request() or not self.headers.get('Content-Type', '').startswith('application/json'):
            return self.send_json({'error': 'Local JSON requests only'}, 403)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            path = urllib.parse.urlsplit(self.path).path
            if not 0 < length <= (22 * 1024 * 1024 if path == '/api/picker/photo' else 65536):
                raise ValueError('Invalid request size')
            value = json.loads(self.rfile.read(length))
            if path == '/api/picker/photo':
                with WRITE_LOCK:
                    return self.send_json(save_photo(value, self.server.inventory))
            if urllib.parse.urlsplit(self.path).path == '/api/picker/apply':
                if picker.CHOICES_DB != PRIVATE / 'costume-backfill.sqlite':
                    raise ValueError('Publishing is disabled for isolated verification')
                with WRITE_LOCK:
                    return self.send_json(apply_choices())
            if urllib.parse.urlsplit(self.path).path == '/api/picker':
                with WRITE_LOCK:
                    return self.send_json(save_choice(value, self.server.inventory))
            if urllib.parse.urlsplit(self.path).path == '/api/move':
                photo_id = value.get('photoId')
                group_id = value.get('groupId')
                if photo_id not in self.server.media or (group_id != '__new__' and group_id not in self.server.by_id):
                    raise ValueError('Unknown photo or group')
                with WRITE_LOCK:
                    if group_id == '__new__':
                        group_id = 'separate-' + photo_id
                        groups_path = PRIVATE / 'costume-visual-groups.json'
                        groups = json.loads(groups_path.read_text())
                        if not any(group['id'] == group_id for group in groups):
                            groups.append({'id': group_id, 'description': 'Separate outfit · ' + photo_id, 'photoCodes': [photo_id], 'basis': 'Manual split in local costume viewer'})
                            temporary = groups_path.with_suffix('.json.tmp')
                            temporary.write_text(json.dumps(groups, ensure_ascii=False, indent=2))
                            temporary.replace(groups_path)
                    moves_path = PRIVATE / 'costume-photo-moves.json'
                    moves = json.loads(moves_path.read_text()) if moves_path.exists() else {}
                    moves[photo_id] = group_id
                    temporary = moves_path.with_suffix('.json.tmp')
                    temporary.write_text(json.dumps(moves, ensure_ascii=False, indent=2))
                    temporary.replace(moves_path)
                    set_inventory(self.server)
                    export_labels(self.server.inventory)
                return self.send_json({'ok': True, 'groupId': group_id})
            image_id = value.get('imageId')
            if image_id not in self.server.by_id:
                raise ValueError('Unknown image')
            path = urllib.parse.urlsplit(self.path).path
            with WRITE_LOCK:
                if path == '/api/cursor':
                    with connect() as db:
                        db.execute("insert into state values ('cursor',?) on conflict(key) do update set value=excluded.value", (image_id,))
                    return self.send_json({'ok': True})
                if path != '/api/labels':
                    return self.send_json({'error': 'Not found'}, 404)
                status = value.get('status')
                if status not in ['labeled', 'skipped', 'unlabeled']:
                    raise ValueError('Unknown label status')
                assignments = value.get('assignments', []) if status == 'labeled' else []
                if status == 'labeled' and (not isinstance(assignments, list) or not assignments):
                    raise ValueError('Enter a costume name')
                if len(assignments) > 20:
                    raise ValueError('A costume group can have at most 20 costume assignments')
                member_ids = {m['id'] for m in self.server.inventory['members']}
                clean = []
                for assignment in assignments:
                    name = assignment.get('costume', '').strip()
                    selected = assignment.get('memberIds', [])
                    if not name or len(name) > 120:
                        raise ValueError('Costume name must be 1–120 characters')
                    if not isinstance(selected, list) or not set(selected).issubset(member_ids):
                        raise ValueError('Unknown member')
                    clean.append({'costume': name, 'memberIds': sorted(set(selected))})
                record = {'status': status, 'assignments': clean, 'updatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat()}
                with connect() as db:
                    if status == 'unlabeled':
                        db.execute('delete from labels where image_id=?', (image_id,))
                    else:
                        db.execute('insert into labels values (?,?) on conflict(image_id) do update set value=excluded.value', (image_id, json.dumps(record, ensure_ascii=False)))
                    db.execute("insert into state values ('cursor',?) on conflict(key) do update set value=excluded.value", (image_id,))
                export_labels(self.server.inventory)
                return self.send_json({'ok': True, 'label': record})
        except (ValueError, TypeError, AttributeError, json.JSONDecodeError) as error:
            return self.send_json({'error': str(error)}, 400)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8768)
    parser.add_argument('--choices-db', type=pathlib.Path)
    options = parser.parse_args()
    if options.choices_db:
        picker.CHOICES_DB = options.choices_db.resolve()
    inventory = build_inventory()
    initialize()
    server = http.server.ThreadingHTTPServer(('127.0.0.1', options.port), Viewer)
    set_inventory(server)
    print(f"Costume backfill: http://127.0.0.1:{options.port} · {len(inventory['images'])} images", flush=True)
    server.serve_forever()
