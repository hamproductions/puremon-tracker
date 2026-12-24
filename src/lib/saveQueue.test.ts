import { expect, test } from 'bun:test';
import { SaveQueue } from './saveQueue';

function server(initial: number) {
  const state = { value: initial, requests: [] as number[] };
  const replies: ((ok: boolean) => void)[] = [];
  const save = (value: number) => {
    state.requests.push(value);
    return new Promise<void>((resolve, reject) => {
      replies.push((ok) => {
        if (ok) state.value = value;
        if (ok) resolve();
        else reject(new Error('refused'));
      });
    });
  };
  const reply = async (ok: boolean) => {
    replies.shift()?.(ok);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { state, save, reply };
}

test('only the newest waiting value is sent, after the running save', async () => {
  const { state, save, reply } = server(0);
  const queue = new SaveQueue<number>();
  const fails: number[] = [];
  for (const value of [1, 2, 3, 4])
    queue.push('card', 0, { value, save, onFail: (confirmed) => fails.push(confirmed) });
  expect(state.requests).toEqual([1]);
  await reply(true);
  expect(state.requests).toEqual([1, 4]);
  await reply(true);
  expect(state.value).toBe(4);
  expect(fails).toEqual([]);
});

test('a failure returns to the last value the server confirmed', async () => {
  const { state, save, reply } = server(5);
  const queue = new SaveQueue<number>();
  const fails: number[] = [];
  const push = (value: number, before: number) =>
    queue.push('card', before, { value, save, onFail: (confirmed) => fails.push(confirmed) });
  push(6, 5);
  push(7, 6);
  await reply(false);
  await reply(false);
  expect(fails).toEqual([5]);
  push(8, 5);
  push(9, 8);
  await reply(true);
  await reply(false);
  expect(fails).toEqual([5, 8]);
  expect(state.value).toBe(8);
});

test('a load that overlaps a save is repeated once saving is done', async () => {
  const { state, save, reply } = server(0);
  const queue = new SaveQueue<number>();
  const answers: ((value: number) => void)[] = [];
  const result = queue.read(
    () =>
      new Promise<number>((resolve) => {
        answers.push(resolve);
      })
  );
  queue.push('card', 0, { value: 1, save, onFail: () => {} });
  answers[0](0);
  await reply(true);
  await reply(true);
  answers[1](state.value);
  expect(await result).toBe(1);
});
