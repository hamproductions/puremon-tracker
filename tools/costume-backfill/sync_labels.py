import hashlib
import json
import sqlite3
import uuid
import unicodedata

from build_inventory import PRIVATE, ROOT, build_inventory


def sync_labels(catalog=None):
    target = ROOT / 'data/performances/costume-labels.json'
    previous = json.loads(target.read_text())
    backup = PRIVATE / 'costume-labels-before-event-rebinding.json'
    if not backup.exists():
        backup.write_bytes(target.read_bytes())
    with sqlite3.connect(f'file:{PRIVATE / "costume-backfill.sqlite"}?mode=ro', uri=True) as db:
        labels = {key: json.loads(value) for key, value in db.execute('select image_id,value from labels')}
    catalog = catalog if catalog is not None else json.loads((ROOT / 'public/performances/catalog.json').read_text())
    inventory = build_inventory(catalog)
    performances = {item['id']: item for item in catalog['performances']}
    definitions = {item['id']: item for item in previous['costumes']}
    custom_path = PRIVATE / 'costume-picker-definitions.json'
    for definition in json.loads(custom_path.read_text()) if custom_path.exists() else []:
        if definition['id'] in definitions and definitions[definition['id']]['name'] != definition['name']:
            raise ValueError('Costume definition IDs are immutable')
        definitions[definition['id']] = definition
    key = lambda value: unicodedata.normalize('NFKC', value).strip().casefold()
    by_name = {key(item['name']): item['id'] for item in definitions.values() if not item.get('memberId')}
    groups = []
    raw_groups = json.loads((PRIVATE / 'costume-visual-groups.json').read_text())
    moves = json.loads((PRIVATE / 'costume-photo-moves.json').read_text())
    source_groups = {group['id']: group for group in inventory['images']}
    for group in raw_groups:
        source_groups.setdefault(group['id'], {'id': group['id'], 'photos': []})
    for group in source_groups.values():
        label = labels.get(group['id'], {})
        if label.get('status') != 'labeled':
            continue
        assignments = []
        for assignment in label['assignments']:
            name = assignment['costume'].strip()
            identity = by_name.setdefault(key(name), str(uuid.uuid5(uuid.NAMESPACE_URL, 'puremon-costume:' + key(name))))
            definitions.setdefault(identity, {'id': identity, 'name': name})
            assignments.append({'costumeId': identity, 'memberIds': assignment['memberIds']})
        references = []
        for photo in group['photos']:
            for event_id in photo['eventIds']:
                ids = [identity for identity in photo['performanceIds'] if performances[identity]['eventId'] == event_id]
                if ids:
                    references.append({'id': photo['id'], 'date': photo['date'], 'sourceUrl': photo['sourceUrl'], 'eventIds': [event_id], 'performanceIds': ids, 'imageUrl': photo['url'], 'bindingBasis': photo['dateBasis']})
        raw = next((item for item in raw_groups if item['id'] == group['id']), {})
        photo_ids = [identity for identity in raw.get('photoCodes', []) if moves.get(identity, group['id']) == group['id']]
        photo_ids.extend(identity for identity, destination in moves.items() if destination == group['id'] and identity not in photo_ids)
        groups.append({'groupId': group['id'], 'assignments': assignments, 'references': references, 'photoIds': photo_ids})
    result = {'version': 1, 'sourceSha256': hashlib.sha256(json.dumps(labels, sort_keys=True).encode()).hexdigest(), 'costumes': list(definitions.values()), 'groups': groups}
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'labeledGroups': len(groups), 'costumes': len(definitions), 'references': sum(len(group['references']) for group in groups)}))
    return {**inventory, 'labels': labels}


if __name__ == '__main__':
    sync_labels()
