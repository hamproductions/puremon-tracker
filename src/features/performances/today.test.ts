import { expect, test } from 'bun:test';
import { untilMidnightInJapan } from './usePerformanceToday';

test('the day changes at midnight in Japan', () => {
  const at = (time: string) => untilMidnightInJapan(Date.parse(time));
  expect(at('2026-12-31T23:59:00+09:00')).toBe(60_000);
  expect(at('2027-01-01T00:00:00+09:00')).toBe(86_400_000);
  expect(at('2026-12-31T21:00:00Z')).toBe(18 * 3_600_000);
});
