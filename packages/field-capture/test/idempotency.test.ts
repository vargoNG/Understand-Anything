import { describe, expect, it } from 'vitest';
import {
  InMemoryIdempotencyStore,
} from '../src/storage/in-memory.js';

describe('InMemoryIdempotencyStore', () => {
  it('runs work once and replays the outcome on retry', async () => {
    const store = new InMemoryIdempotencyStore();
    let runs = 0;
    const first = await store.runOnce('k', async () => {
      runs += 1;
      return { artifactId: 'A' };
    });
    const second = await store.runOnce('k', async () => {
      runs += 1;
      return { artifactId: 'B' };
    });
    expect(first.kind).toBe('executed');
    expect(second.kind).toBe('replayed');
    expect(first.outcome.artifactId).toBe('A');
    expect(second.outcome.artifactId).toBe('A');
    expect(runs).toBe(1);
  });

  it('serializes concurrent callers with the same key', async () => {
    const store = new InMemoryIdempotencyStore();
    let runs = 0;
    const work = async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 5));
      return { n: runs };
    };
    const [a, b, c] = await Promise.all([
      store.runOnce('k', work),
      store.runOnce('k', work),
      store.runOnce('k', work),
    ]);
    expect(runs).toBe(1);
    expect(a.outcome.n).toBe(1);
    expect(b.outcome.n).toBe(1);
    expect(c.outcome.n).toBe(1);
    expect([a.kind, b.kind, c.kind].sort()).toEqual([
      'executed',
      'replayed',
      'replayed',
    ]);
  });

  it('different keys execute independently', async () => {
    const store = new InMemoryIdempotencyStore();
    let runs = 0;
    await store.runOnce('a', async () => {
      runs += 1;
      return 1;
    });
    await store.runOnce('b', async () => {
      runs += 1;
      return 2;
    });
    expect(runs).toBe(2);
  });
});
