import json
import os
import subprocess

from build_inventory import PRIVATE, ROOT
from coverage import build_coverage, load_catalog
from sync_labels import sync_labels


def reconcile():
    catalog = load_catalog()
    snapshot = PRIVATE / 'costume-reconcile-catalog.json'
    snapshot.write_text(json.dumps(catalog, ensure_ascii=False))
    inventory = sync_labels(catalog)
    env = {**os.environ, 'DO_NOT_TRACK': '1', 'UV_THREADPOOL_SIZE': '1', 'RAYON_NUM_THREADS': '1'}
    output = PRIVATE / 'costume-rebound-catalog.json'
    subprocess.run(['node', 'scripts/performances/costumes.mjs', '--write-preview', '--catalog', str(snapshot.relative_to(ROOT)), '--export-catalog', str(output.relative_to(ROOT))], cwd=ROOT, env=env, check=True)
    subprocess.run(['bun', 'scripts/performances/import.mjs', '--input', str(output.relative_to(ROOT))], cwd=ROOT, env=env, check=True)
    build_coverage(catalog, inventory)


if __name__ == '__main__':
    reconcile()
