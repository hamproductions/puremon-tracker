import datetime
import hashlib
import json
import pathlib
import re
import sqlite3
import os
import subprocess
import base64
import unicodedata
import uuid

from build_inventory import FLASTA_MEDIA, FLASTA_PROJECT, PRIVATE, ROOT, read_json

CHOICES_DB = PRIVATE / 'costume-backfill.sqlite'


def archive_photos():
    source = (FLASTA_PROJECT / 'src/components/print/workspace/albumData.ts').read_text()
    pages = json.loads(source.split('export const activityPages: ActivityPage[] = ', 1)[1].split('\n\nexport const mosaicSrc', 1)[0])
    posts = {}
    for handle, prefix in [('purelymonster', 'P'), ('ayumi_momose_', 'A')]:
        for index, post in enumerate(read_json(FLASTA_MEDIA / handle / 'index.json', []), 1):
            posts[post.get('num') or f'{prefix}{index:03}'] = post
    excluded = read_json(PRIVATE / 'costume-excluded-references.json', {})
    photos = []
    for page in pages:
        for item in page['photos']:
            identity = pathlib.Path(item['src']).stem
            if excluded.get(identity, '').startswith('Source post describes'):
                continue
            post = posts.get(identity, {})
            photos.append({'id': identity, 'date': item['event'], 'sourceUrl': post.get('url', ''), 'url': post.get('media', ''), '_local': str((FLASTA_PROJECT / 'public' / item['src'].lstrip('/')).resolve())})
    photos.extend(read_json(PRIVATE / 'costume-additional-photos.json', []))
    identities = {photo['id'] for photo in photos}
    for identity, post in read_json(PRIVATE / 'context-posts.json', {}).items():
        recovered = read_json(PRIVATE / f'picker-parent-{identity}.json', {})
        if recovered.get('id_str') != identity or recovered.get('user', {}).get('id_str') != post.get('authorId'):
            continue
        for index, photo in enumerate(recovered.get('photos', [])):
            code = f'parent-{identity}-{index}'
            if code not in identities:
                photos.append({'id': code, 'date': post['postedAt'][:10], 'sourceUrl': post['url'], 'url': photo['url']})
                identities.add(code)
    return photos


def saved_choices():
    with sqlite3.connect(CHOICES_DB) as db:
        db.execute('create table if not exists performance_choices (case_id text primary key, value text not null)')
        return {identity: json.loads(value) for identity, value in db.execute('select case_id,value from performance_choices')}


def name_key(value):
    return unicodedata.normalize('NFKC', value).strip().casefold()


def custom_costumes():
    with sqlite3.connect(CHOICES_DB) as db:
        db.execute('create table if not exists costume_definitions (id text primary key, name_key text unique not null, name text not null, photo_id text)')
        return [{'id': identity, 'name': name, 'imageUrl': '/media/' + photo if photo else None} for identity, name, photo in db.execute('select id,name,photo_id from costume_definitions order by name')]


def picker_data(inventory):
    catalog = read_json(PRIVATE / 'costume-reconcile-catalog.json', {})
    events = {event['id']: event for event in catalog['events']}
    canonical = read_json(ROOT / 'data/performances/costume-labels.json', {})
    reviews = read_json(ROOT / 'data/performances/costume-performance-reviews.json', {})
    photos = archive_photos()
    by_photo = {photo['id']: photo for photo in photos}
    choices = saved_choices()
    chosen_performances = {identity for choice in choices.values() for identity in choice.get('performanceIds', [])}
    image_by_costume = {}
    photo_costumes = {}
    for group in canonical['groups']:
        source_group = next((item for item in inventory['images'] if item['id'] == group['groupId']), {})
        references = list(group['references']) + source_group.get('photos', []) + [{'id': identity} for identity in group.get('photoIds', [])]
        for reference in references:
            if reference['id'] not in by_photo:
                continue
            for assignment in group['assignments']:
                image_by_costume.setdefault(assignment['costumeId'], '/media/' + reference['id'])
                photo_costumes.setdefault(reference['id'], set()).add(assignment['costumeId'])
    for review in reviews['birthdayReviews']:
        for assignment in review['assignments']:
            image_by_costume.setdefault(assignment['costumeId'], '/media/' + review['evidence'][0]['photoCode'])
    costumes = []
    for costume in canonical['costumes']:
        if costume['id'] not in image_by_costume or costume.get('memberId'):
            continue
        member = next((member for member in catalog['members'] if member['id'] == costume.get('memberId')), None)
        costumes.append({'id': costume['id'], 'name': ((member['name'] + ' ') if member else '') + costume['name'], 'imageUrl': image_by_costume[costume['id']]})
    for costume in custom_costumes():
        if not any(item['id'] == costume['id'] for item in costumes):
            costumes.append(costume)
    ready = {performance['id'] for performance in read_json(ROOT / 'data/performances/costume-backfill.json', {}).get('performances', [])}
    cases = {}
    for performance in catalog['performances']:
        if performance.get('status') != 'published' or performance.get('costumes') or (performance['id'] in ready and performance['id'] not in chosen_performances):
            continue
        event = events[performance['eventId']]
        family = re.sub(r'[【\[（(]?\s*[12１２一二]\s*部\s*[】\]）)]?', '', event['title']).strip()
        identity = hashlib.sha256((event['date'] + ':' + event['venueName'] + ':' + family).encode()).hexdigest()[:20]
        item = cases.setdefault(identity, {'id': identity, 'date': event['date'], 'title': family, 'performanceIds': [], 'photos': [], 'suggestedCostumeIds': [], 'slots': []})
        item['performanceIds'].append(performance['id'])
        item['slots'].append(performance.get('label') or event['title'])
        for photo in photos:
            if photo['date'] == event['date'] and photo['id'] not in {value['id'] for value in item['photos']}:
                item['photos'].append({'id': photo['id'], 'url': '/media/' + photo['id'], 'sourceUrl': photo['sourceUrl']})
                item['suggestedCostumeIds'].extend(photo_costumes.get(photo['id'], []))
    available = []
    without_photos = []
    visual = read_json(PRIVATE / 'costume-visual-resolutions.json', {}).get('resolutions', [])
    for identity, item in cases.items():
        for resolution in visual:
            if resolution.get('independentlyVerified') and resolution.get('caseId') == identity and set(resolution.get('photoIds', [])) <= {photo['id'] for photo in item['photos']}:
                item['suggestedCostumeIds'].append(resolution['costumeId'])
        item['suggestedCostumeIds'] = sorted(set(item['suggestedCostumeIds']))
        item['scopeLabel'] = 'Applies to ' + (('both' if len(item['performanceIds']) == 2 else 'all ' + str(len(item['performanceIds']))) + ' sessions: ' + ' / '.join(item['slots']) if len(item['performanceIds']) > 1 else item['slots'][0])
        birthday = next((member for member in catalog['members'] if re.search('birthday|バースデー|生誕', item['title'], re.I) and re.sub(r'\s', '', member['name']) in re.sub(r'\s', '', item['title'])), None)
        if birthday:
            item['scopeLabel'] = 'Choose the other members’ costume. ' + birthday['name'] + ' keeps their birthday outfit.'
        if identity in choices:
            item['selection'] = choices[identity]
        if item['photos']:
            available.append(item)
        else:
            without_photos.append(item)
    available.sort(key=lambda item: (bool(item.get('selection')), item['date'], item['title']))
    return {'costumes': costumes, 'cases': available + without_photos, 'members': catalog['members'], 'pendingPhotoRecovery': without_photos, 'readyToApply': len(ready - {performance['id'] for performance in catalog['performances'] if performance.get('costumes')})}, by_photo


def save_choice(value, inventory):
    data, _ = picker_data(inventory)
    item = next((item for item in data['cases'] if item['id'] == value.get('caseId')), None)
    if not item:
        raise ValueError('Unknown event or session')
    if 'costumeName' in value:
        if not isinstance(value['costumeName'], str) or not 1 <= len(value['costumeName'].strip()) <= 120:
            raise ValueError('Enter a costume name of 1–120 characters')
        name = value['costumeName'].strip()
        costume = next((costume for costume in data['costumes'] if name_key(costume['name']) == name_key(name)), None)
        if not costume:
            identity = str(uuid.uuid5(uuid.NAMESPACE_URL, 'puremon-costume:' + name_key(name)))
            photo_id = item['photos'][0]['id'] if item['photos'] else None
            with sqlite3.connect(CHOICES_DB) as db:
                db.execute('insert into costume_definitions (id,name_key,name,photo_id) values (?,?,?,?) on conflict(name_key) do nothing', (identity, name_key(name), name, photo_id))
            costume = next(costume for costume in custom_costumes() if name_key(costume['name']) == name_key(name))
    else:
        costume = next((costume for costume in data['costumes'] if costume['id'] == value.get('costumeId')), None)
    if not costume:
        raise ValueError('Enter a costume name')
    record = {'reviewed': True, 'costumeId': costume['id'], 'costumeName': costume['name'], 'performanceIds': item['performanceIds'], 'photoIds': [photo['id'] for photo in item['photos']], 'updatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'basis': 'Owner confirmed the costume for the displayed event/session references using the local photo form.'}
    with sqlite3.connect(CHOICES_DB) as db:
        db.execute('insert into performance_choices values (?,?) on conflict(case_id) do update set value=excluded.value', (item['id'], json.dumps(record)))
    result = saved_choices()
    if CHOICES_DB == PRIVATE / 'costume-backfill.sqlite':
        (PRIVATE / 'costume-performance-choices.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        (PRIVATE / 'costume-picker-definitions.json').write_text(json.dumps([{'id': costume['id'], 'name': costume['name']} for costume in custom_costumes()], ensure_ascii=False, indent=2) + '\n')
    return {'ok': True, 'selection': record, 'costume': costume}


def save_photo(value, inventory):
    data, _ = picker_data(inventory)
    item = next((item for item in data['cases'] if item['id'] == value.get('caseId')), None)
    media_type = value.get('mimeType')
    extensions = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'}
    if not item or media_type not in extensions or not isinstance(value.get('data'), str):
        raise ValueError('Choose a JPEG, PNG or WebP photo for this event')
    content = base64.b64decode(value['data'], validate=True)
    if not 0 < len(content) <= 15 * 1024 * 1024:
        raise ValueError('Photo must be at most 15 MB')
    valid = content.startswith(b'\xff\xd8\xff') if media_type == 'image/jpeg' else content.startswith(b'\x89PNG\r\n\x1a\n') if media_type == 'image/png' else content.startswith(b'RIFF') and content[8:12] == b'WEBP'
    if not valid:
        raise ValueError('Photo content does not match its image type')
    identity = 'upload-' + hashlib.sha256(content).hexdigest()[:24]
    directory = PRIVATE / 'costume-owner-photos'
    directory.mkdir(exist_ok=True)
    target = directory / (identity + extensions[media_type])
    target.write_bytes(content)
    manifest = PRIVATE / 'costume-additional-photos.json'
    photos = read_json(manifest, [])
    if not any(photo['id'] == identity and photo['date'] == item['date'] for photo in photos):
        photos.append({'id': identity, 'date': item['date'], 'performanceIds': item['performanceIds'], 'sourceUrl': '', 'url': '', '_local': str(target), 'eventEvidence': 'Owner supplied photo for the selected event in the local picker.'})
        temporary = manifest.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(photos, ensure_ascii=False, indent=2) + '\n')
        temporary.replace(manifest)
    return {'ok': True, 'photoId': identity}


def apply_choices():
    env = {**os.environ, 'DO_NOT_TRACK': '1', 'UV_THREADPOOL_SIZE': '1', 'RAYON_NUM_THREADS': '1'}
    commands = [
        ['node', 'tools/costume-backfill/publish.mjs', 'capture', 'data/performances/private/costume-picker-live-before.json'],
        ['node', 'scripts/performances/costumes.mjs', '--catalog', 'data/performances/private/costume-picker-live-before.json', '--export-catalog', 'data/performances/private/costume-picker-apply.json'],
        ['bun', 'scripts/performances/import.mjs', '--input', 'data/performances/private/costume-picker-apply.json'],
        ['node', 'tools/costume-backfill/publish.mjs', 'plan', 'data/performances/private/costume-picker-apply.json'],
        ['node', 'tools/costume-backfill/publish.mjs', 'apply', 'data/performances/private/costume-picker-apply.json']
    ]
    receipt = []
    applied = 0
    for command in commands:
        result = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
        receipt.append({'command': command, 'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
        (PRIVATE / 'costume-picker-apply-receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2))
        if result.returncode:
            raise ValueError('Could not finish publishing costumes. Your choices are saved. See costume-picker-apply-receipt.json for details.')
        if command[-2] == 'apply':
            applied = json.loads(result.stdout)['actions'].get('published', 0)
    from reconcile import reconcile
    reconcile()
    catalog = read_json(PRIVATE / 'costume-reconcile-catalog.json', {})
    return {'ok': True, 'applied': applied, 'remaining': sum(not performance.get('costumes') for performance in catalog['performances'])}
