import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
PRIVATE = ROOT / 'data/performances/private'


def load_catalog():
    env = dict(line.split('=', 1) for line in (ROOT / '.env').read_text().splitlines() if '=' in line and not line.startswith('#'))
    url = env['PUBLIC_ENV__SUPABASE_URL'].strip('\"\'')
    key = env['PUBLIC_ENV__SUPABASE_ANON_KEY'].strip('\"\'')
    request = urllib.request.Request(url + '/rest/v1/rpc/get_performance_catalog', data=b'{}', headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(request, timeout=30))


def build_coverage(catalog=None, inventory=None):
    inventory = inventory if inventory is not None else json.load(urllib.request.urlopen('http://127.0.0.1:8768/api/inventory', timeout=15))
    catalog = catalog if catalog is not None else load_catalog()
    events = {event['id']: event for event in catalog['events']}
    reviews = json.loads((ROOT / 'data/performances/costume-performance-reviews.json').read_text())
    held = {review['date'] for review in reviews['manualReview'] if not review.get('allowAutomaticAssignment')}
    backfill = json.loads((ROOT / 'data/performances/costume-backfill.json').read_text())
    ready = {performance['id'] for performance in backfill['performances']}
    rows = []
    for performance in catalog['performances']:
        event = events[performance['eventId']]
        matches = []
        for group in inventory['images']:
            photos = [photo for photo in group['photos'] if performance['id'] in photo['performanceIds'] + photo.get('candidatePerformanceIds', [])]
            if photos:
                matches.append({'groupId': group['id'], 'label': inventory['labels'].get(group['id']), 'photos': photos})
        tagged = bool(performance.get('costumes'))
        state = 'published' if tagged else 'ready' if performance['id'] in ready else 'held' if event['date'] in held else 'session' if matches else 'research'
        rows.append({'id': performance['id'], 'date': event['date'], 'title': event['title'], 'slot': performance.get('label', ''), 'venue': event['venueName'], 'tagged': tagged, 'state': state, 'local': matches, 'eventernoteUrl': event.get('eventernoteUrl')})
    rows.sort(key=lambda row: (row['date'], row['title'], row['slot']), reverse=True)
    missing = [row for row in rows if not row['tagged']]
    groups = {}
    for source_group in inventory['images']:
        label = inventory['labels'].get(source_group['id'], {})
        if label.get('status') != 'labeled':
            continue
        identity = json.dumps(label['assignments'], sort_keys=True, ensure_ascii=False)
        group = groups.setdefault(identity, {'names': [assignment['costume'] for assignment in label['assignments']], 'sourceGroupIds': [], 'photos': {}, 'performanceIds': set()})
        group['sourceGroupIds'].append(source_group['id'])
        for photo in source_group['photos']:
            group['photos'][photo['id']] = {'id': photo['id'], 'sourceUrl': photo['sourceUrl'], 'date': photo['date']}
            group['performanceIds'].update(photo['performanceIds'] + photo.get('candidatePerformanceIds', []))
    rendered_groups = [{**group, 'photos': list(group['photos'].values()), 'performanceIds': sorted(group['performanceIds'])} for group in groups.values()]
    rendered_groups.sort(key=lambda group: (-sum(row['id'] in group['performanceIds'] and not row['tagged'] for row in rows), ' / '.join(group['names'])))
    summary = {'published': len(rows), 'assigned': len(rows) - len(missing), 'missing': len(missing), 'activeGroups': len(inventory['images']), 'labeledGroups': sum(inventory['labels'].get(group['id'], {}).get('status') == 'labeled' for group in inventory['images']), 'missingWithLocalPhotos': sum(bool(row['local']) for row in missing), 'readyToPublish': sum(row['state'] == 'ready' for row in missing), 'savedCostumes': len(rendered_groups)}
    data = {'summary': summary, 'performances': rows, 'groups': rendered_groups}
    (PRIVATE / 'costume-coverage.json').write_text(json.dumps(data, ensure_ascii=False, indent=2))
    serialized = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c')
    template = (ROOT / 'tools/costume-backfill/coverage.html').read_text()
    (PRIVATE / 'costume-coverage.html').write_text(template.replace('{{data}}', serialized))
    print(json.dumps(summary))
    return data


if __name__ == '__main__':
    build_coverage()
