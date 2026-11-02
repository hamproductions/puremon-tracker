import hashlib
import json
import pathlib
import re
import unicodedata
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parents[2]
PRIVATE = ROOT / 'data/performances/private'
FLASTA_MEDIA = ROOT.parent / 'flasta-research/assets/x-media'
FLASTA_PROJECT = ROOT.parent / 'flasta-research/project'


def read_json(path, fallback):
    return json.loads(path.read_text()) if path.exists() else fallback


def event_text(value):
    value = unicodedata.normalize('NFKC', value).casefold()
    for generic in ['ピュアリーモンスター', 'ピュアモン', 'リリースイベント', '発売記念', 'イベントスペース', 'シングル', 'presents', 'しゅがぴゅあ']:
        value = value.replace(generic, '')
    return re.sub(r'[^a-z0-9ぁ-んァ-ヶ一-龥ー]', '', value)


def source_matches(post, event, sources):
    if any(sources.get(e.get('sourceId'), {}).get('url') == post.get('url') for e in event.get('evidence', [])):
        return True
    text = event_text(post.get('text', ''))
    for field in ['title', 'venueName']:
        value = event_text(event.get(field, ''))
        if len(value) >= 6 and any(value[i:i + 6] in text for i in range(len(value) - 5)):
            return True
    return False


def build_inventory(catalog=None):
    catalog = catalog if catalog is not None else read_json(ROOT / 'public/performances/catalog.json', {})
    members = read_json(PRIVATE / 'costume-inventory-members.json', [])
    members = [{'id': m['id'], 'name': m['name'], 'color': m['color']} for m in sorted(members, key=lambda m: m.get('order', 0))] or catalog.get('members', [])
    source = (FLASTA_PROJECT / 'src/components/print/workspace/albumData.ts').read_text()
    pages = json.loads(source.split('export const activityPages: ActivityPage[] = ', 1)[1].split('\n\nexport const mosaicSrc', 1)[0])
    performance_events = {p['eventId'] for p in catalog.get('performances', []) if p.get('status') == 'published'}
    sources = {s['id']: s for s in catalog.get('sources', [])}
    reviewed = {pathlib.Path(p['src']).stem: p for page in pages for p in page['photos']}
    posts = {}
    for handle, prefix in [('ayumi_momose_', 'A'), ('purelymonster', 'P')]:
        for index, post in enumerate(read_json(FLASTA_MEDIA / handle / 'index.json', []), 1):
            posts[post.get('num') or f'{prefix}{index:03}'] = {**post, 'handle': handle}
    groups = read_json(PRIVATE / 'costume-visual-groups.json', [])
    moves = read_json(PRIVATE / 'costume-photo-moves.json', {})
    bindings = read_json(ROOT / 'data/performances/costume-event-bindings.json', {}).get('bindings', {})
    images = []
    seen = set()
    excluded = {}
    non_live_codes = {'A333', 'A400', 'A481', 'A547', 'A588', 'P118', 'A591', 'A592', 'P119', 'A593', 'A594', 'A595', 'A596', 'A597', 'A598'}
    for group in groups:
        codes = [code for code in group['photoCodes'] if moves.get(code, group['id']) == group['id']]
        codes += [code for code, destination in moves.items() if destination == group['id'] and code not in codes]
        photos = []
        for code in codes:
            item = reviewed[code]
            if code in non_live_codes:
                excluded[code] = 'Source post describes a talk, signing, photo session, lesson, sports or solo theatre event rather than a Puremon live performance'
                seen.add(code)
                continue
            post = posts.get(code, {})
            date = item['event']
            candidates = [e for e in catalog.get('events', []) if e.get('date') == date and e['id'] in performance_events]
            matched = [e for e in candidates if source_matches(post, e, sources)]
            binding = bindings.get(code)
            candidate_performances = []
            if binding:
                if binding.get('sourceUrl') != post.get('url') or not binding.get('basis', '').strip():
                    raise ValueError(f'Invalid reviewed event binding: {code}')
                performances = binding['performanceIds']
                bound = [p for p in catalog.get('performances', []) if p['id'] in performances and p.get('status') == 'published']
                event_ids = sorted({p['eventId'] for p in bound})
                if len(bound) != len(performances) or not set(event_ids).issubset({e['id'] for e in candidates}):
                    raise ValueError(f'Event binding date or performance mismatch: {code}')
            elif len(matched) == 1:
                event_ids = [matched[0]['id']]
                performances = [p['id'] for p in catalog.get('performances', []) if p.get('eventId') in event_ids and p.get('status') == 'published']
            elif len(matched) > 1 and len({e.get('venueName') for e in matched}) == 1 and len({event_text(re.sub(r'[【\[（(]?\s*[12１２一二]\s*部\s*[】\]）)]?', '', e['title'])) for e in matched}) == 1:
                event_ids = [event['id'] for event in matched]
                performances = []
                candidate_performances = [p['id'] for p in catalog.get('performances', []) if p.get('eventId') in event_ids and p.get('status') == 'published']
            else:
                excluded[code] = 'No unique published Puremon performance match from event date plus source post title/venue evidence'
                seen.add(code)
                continue
            title = ' / '.join(e['title'] for e in candidates) or item.get('label') or date
            local = FLASTA_PROJECT / 'public' / item['src'].lstrip('/')
            if not local.is_file():
                raise ValueError(f'Missing reviewed event photo: {code}')
            photos.append({'id': code, 'url': post.get('media') or 'https://local.flasta/' + code, 'title': title, 'date': date, 'sourceUrl': post.get('url', ''), 'context': post.get('text', ''), 'eventIds': event_ids, 'candidateEventIds': [e['id'] for e in candidates], 'performanceIds': performances, 'candidatePerformanceIds': candidate_performances, 'dateBasis': binding['basis'] if binding else 'Event matched; exact session unresolved' if candidate_performances else 'Reviewed date plus unique source title/venue match to published Puremon performance', '_local': str(local.resolve())})
            seen.add(code)
        if not photos:
            continue
        photos.sort(key=lambda p: (not p['id'].startswith('P'), p['date'], p['id']))
        dates = sorted({p['date'] for p in photos})
        images.append({'id': group['id'], 'url': photos[0]['url'], 'sourceType': 'Event costume groups', 'title': group['description'], 'date': dates[0] + (' – ' + dates[-1] if len(dates) > 1 else ''), 'sourceUrl': photos[0]['sourceUrl'], 'memberIds': [], 'context': f"{len(photos)} event photos · {len(dates)} dates. Visual grouping for review; costume name is yours to assign.", 'photos': photos, 'eventIds': sorted({e for p in photos for e in p['eventIds']}), 'performanceIds': sorted({e for p in photos for e in p['performanceIds']})})
    if seen != set(reviewed):
        raise ValueError(f'Uncovered event photos: {sorted(set(reviewed) - seen)}')
    images.sort(key=lambda g: -len(g['photos']))
    suggestions = sorted({s['title'] for s in catalog.get('songs', []) if s.get('repertoire') == 'original'})
    result = {'images': images, 'members': members, 'suggestions': suggestions}
    PRIVATE.mkdir(parents=True, exist_ok=True)
    (PRIVATE / 'costume-excluded-references.json').write_text(json.dumps(excluded, ensure_ascii=False, indent=2))
    (PRIVATE / 'costume-image-inventory.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
    return result


if __name__ == '__main__':
    inventory = build_inventory()
    print(json.dumps({'groups': len(inventory['images']), 'eventPhotos': sum(len(g['photos']) for g in inventory['images'])}, ensure_ascii=False))
