import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb, type FlutePracticeDb } from './db';
import { createLessonRepo } from './lesson-repo';

let counter = 0;
const opened: FlutePracticeDb[] = [];

async function freshDb(): Promise<FlutePracticeDb> {
  const r = await openDb({}, `lesson-repo-test-${++counter}`);
  if (!r.ok) throw new Error('open failed');
  opened.push(r.value);
  return r.value;
}

afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

describe('lesson-repo (AD-8)', () => {
  it('puts, gets and lists progress by lesson slug', async () => {
    const repo = createLessonRepo(await freshDb());
    expect(await repo.get('mi-fa-sol')).toEqual({ ok: true, value: null });
    const p = { lessonId: 'mi-fa-sol', currentStep: 2, done: false, updatedAt: 5 };
    expect((await repo.put(p)).ok).toBe(true);
    expect(await repo.get('mi-fa-sol')).toEqual({ ok: true, value: p });
    await repo.put({ ...p, currentStep: 3, updatedAt: 6 });
    await repo.put({ lessonId: 'other', currentStep: 0, done: true, updatedAt: 7 });
    const all = await repo.all();
    expect(all.ok && Object.keys(all.value).sort()).toEqual(['mi-fa-sol', 'other']);
    expect(all.ok && all.value['mi-fa-sol'].currentStep).toBe(3);
  });

  it('rejects an invalid row on write and skips one on read', async () => {
    const db = await freshDb();
    const repo = createLessonRepo(db);
    const bad = await repo.put({ lessonId: 'x', currentStep: -1, done: false, updatedAt: 1 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe('content.schema');
    await db.LessonProgress.put({ lessonId: 'legacy', currentStep: 1, done: 'yes', updatedAt: 1 } as never);
    expect(await repo.get('legacy')).toEqual({ ok: true, value: null });
    expect(await repo.all()).toEqual({ ok: true, value: {} });
  });
});
