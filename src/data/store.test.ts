import { afterEach, beforeEach, expect, test } from 'bun:test';
import { attendanceStore } from './store';

const KEY = 'puremon:attendance';
const values = new Map<string, string>();
const previousWindow = globalThis.window;
const previousStorage = globalThis.localStorage;

beforeEach(() => {
  values.clear();
  Object.defineProperty(globalThis, 'window', {
    value: { addEventListener() {}, removeEventListener() {} },
    configurable: true
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    },
    configurable: true
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', { value: previousWindow, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: previousStorage, configurable: true });
});

test('an update keeps marks another tab saved while nothing was subscribed', () => {
  attendanceStore.subscribe(() => {})();
  expect(attendanceStore.get()).toEqual([]);
  values.set(KEY, JSON.stringify(['from-other-tab']));
  attendanceStore.update((ids) => [...ids, 'here']);
  expect(JSON.parse(values.get(KEY) ?? '[]')).toEqual(['from-other-tab', 'here']);
});
