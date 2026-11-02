import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLengthAnnotation, parseTitleAnnotations, preserveArrangement } from './version.mjs';

test('recognizes explicit length markers', () => {
  for (const [annotation, lengthVariant] of [
    ['full', 'full'],
    ['full ver.', 'full'],
    ['フル', 'full'],
    ['short ver.', 'short'],
    ['ショート', 'short'],
    ['1half', 'half'],
    ['1-half', 'half'],
    ['1ハーフ', 'half'],
    ['1chorus', 'one_chorus'],
    ['1コーラス', 'one_chorus'],
    ['ワンコーラス', 'one_chorus']
  ]) {
    assert.deepEqual(parseLengthAnnotation(annotation), { lengthVariant, arrangement: '' });
  }
});

test('keeps arrangement information beside an explicit length marker', () => {
  assert.deepEqual(parseLengthAnnotation('full / acoustic'), {
    lengthVariant: 'full',
    arrangement: 'acoustic'
  });
  assert.deepEqual(parseLengthAnnotation('guitar, short ver.'), {
    lengthVariant: 'short',
    arrangement: 'guitar'
  });
  assert.deepEqual(parseLengthAnnotation('acoustic / full / piano'), {
    lengthVariant: 'full',
    arrangement: 'acoustic / piano'
  });
});

test('missing annotations never imply full length', () => {
  for (const annotation of ['', undefined, '  ']) {
    assert.deepEqual(parseLengthAnnotation(annotation), {
      lengthVariant: 'unspecified',
      arrangement: ''
    });
  }
});

test('extracts Japanese brackets and preserves separate arrangement annotations', () => {
  assert.deepEqual(parseTitleAnnotations('曲名（フル）(acoustic)'), {
    title: '曲名',
    lengthVariant: 'full',
    arrangement: 'acoustic'
  });
  assert.deepEqual(parseTitleAnnotations('曲名（ショート）'), {
    title: '曲名',
    lengthVariant: 'short',
    arrangement: ''
  });
});

test('preserves unknown or ambiguous annotations as arrangements', () => {
  for (const annotation of ['full band', 'shortMC', 'live arrangement', 'full / short']) {
    assert.deepEqual(parseLengthAnnotation(annotation), {
      lengthVariant: 'unspecified',
      arrangement: annotation
    });
  }
});

test('does not restore a consumed length marker as a reviewed arrangement', () => {
  assert.equal(preserveArrangement('', 'full'), '');
  assert.equal(preserveArrangement('', 'short ver. / acoustic'), 'acoustic');
  assert.equal(preserveArrangement('piano', 'full / acoustic'), 'piano');
});
