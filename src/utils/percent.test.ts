import { expect, test } from 'bun:test';
import { percentOf } from './stats';

test('100 % means that nothing is missing', () => {
  expect(percentOf(235, 236)).toBe(99);
  expect(percentOf(236, 236)).toBe(100);
  expect(percentOf(1, 3)).toBe(33);
  expect(percentOf(0, 0)).toBe(0);
});
