function versionForSegment(segment) {
  const value = segment.normalize('NFKC').trim().toLocaleLowerCase();
  if (/^(?:1\s*-?\s*half|1\s*ハーフ)$/.test(value)) return 'half';
  if (/^(?:1\s*-?\s*chorus|1\s*コーラス|ワンコーラス)$/.test(value)) return 'one_chorus';
  if (/^(?:full|フル)(?:\s+(?:ver(?:sion)?\.?|バージョン))?$/.test(value)) return 'full';
  if (/^(?:short|ショート)(?:\s+(?:ver(?:sion)?\.?|バージョン))?$/.test(value)) return 'short';
  return null;
}

export function parseLengthAnnotation(annotation) {
  const value = String(annotation ?? '').trim();
  if (!value) return { lengthVariant: 'unspecified', arrangement: '' };

  const parts = value.split(/([,，、/|+;·])/);
  const matches = [];
  for (let index = 0; index < parts.length; index += 2) {
    const lengthVariant = versionForSegment(parts[index]);
    if (lengthVariant) matches.push({ index, lengthVariant });
  }

  if (matches.length !== 1) return { lengthVariant: 'unspecified', arrangement: value };

  const [match] = matches;
  if (match.index === 0) parts.splice(0, 2);
  else parts.splice(match.index - 1, 2);
  const arrangement = parts
    .join('')
    .replace(/^\s*[,，、/|+;·]+\s*|\s*[,，、/|+;·]+\s*$/g, '')
    .trim();

  return { lengthVariant: match.lengthVariant, arrangement };
}

export function preserveArrangement(current, prior) {
  if (current) return current;
  const parsedPrior = parseLengthAnnotation(prior);
  return parsedPrior.lengthVariant === 'unspecified' ? (prior ?? '') : parsedPrior.arrangement;
}

export function applyPerformanceDefaults(entry, defaults) {
  if (entry.kind !== 'song' || entry.lengthVariant !== 'unspecified') return entry;
  if (defaults?.reviewed !== true || !defaults.reviewBasis?.trim() || defaults.unmarkedSongLengthVariant !== 'full') throw new Error('Unmarked song length requires a reviewed performance default.');
  return { ...entry, lengthVariant: defaults.unmarkedSongLengthVariant };
}

export function parseTitleAnnotations(title) {
  const annotations = [...title.matchAll(/[（(]([^）)]*)[）)]/g)].map((match) => match[1]);
  return {
    title: title.replace(/[（(][^）)]*[）)]/g, '').trim(),
    ...parseLengthAnnotation(annotations.join(' / '))
  };
}
