import { expect, test } from 'bun:test';
import { rememberLoginReturn, takeLoginReturnHash } from './loginReturn';

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key)
  } as unknown as Storage;
}
const place = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

test('login returns to the page with its search, and the part behind # stays in the browser', () => {
  const storage = memory();
  const from = place('/trade', '?c=2026-mxblpd3j', '#l=abc');
  expect(rememberLoginReturn(from, storage)).toBe('/trade?c=2026-mxblpd3j');
  expect(takeLoginReturnHash(place('/trade', '?c=2026-mxblpd3j'), storage)).toBe('#l=abc');
  expect(takeLoginReturnHash(place('/trade'), storage)).toBe('');
});

test('an address that the login refuses leads to Home', () => {
  expect(rememberLoginReturn(place('//evil.test'), memory())).toBe('/');
  expect(rememberLoginReturn(place('/songs/a%2Fb'), memory())).toBe('/');
  expect(rememberLoginReturn(place('/songs', '?q=a\\b'), memory())).toBe('/');
  expect(rememberLoginReturn(place('/songs', '?q=a%2Fb'), memory())).toBe('/songs?q=a%2Fb');
});

test('a stored # part is used only on its own page and never replaces another one', () => {
  const storage = memory();
  rememberLoginReturn(place('/trade', '', '#l=abc'), storage);
  expect(takeLoginReturnHash(place('/songs'), storage)).toBe('');
  rememberLoginReturn(place('/trade', '', '#l=abc'), storage);
  expect(takeLoginReturnHash(place('/trade', '', '#other'), storage)).toBe('');
  rememberLoginReturn(place('/trade', '', '#l=abc'), storage);
  rememberLoginReturn(place('/trade'), storage);
  expect(takeLoginReturnHash(place('/trade'), storage)).toBe('');
  rememberLoginReturn(place('/trade', '', '#l=abc'), storage);
  expect(takeLoginReturnHash(place('/trade'), storage, Date.now() + 3_600_000)).toBe('');
});
