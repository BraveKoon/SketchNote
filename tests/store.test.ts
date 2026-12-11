import { describe, expect, it } from 'vitest';
import { deleteNotebook, listMeta, loadNotebook, saveNotebook } from '../src/store';
import { newNotebook } from '../src/model';

// Node has no IndexedDB, so this exercises the in-memory fallback used when storage is unavailable.
describe('store (memory fallback)', () => {
  it('saves, lists newest first, loads a copy and deletes', async () => {
    const a = newNotebook('A'); a.updatedAt = 1;
    const b = newNotebook('B'); b.updatedAt = 2;
    await saveNotebook(a, 'thumb-a');
    await saveNotebook(b);
    const list = await listMeta();
    expect(list.map((m) => m.title)).toEqual(['B', 'A']);
    expect(list[1].thumb).toBe('thumb-a');
    const loaded = await loadNotebook(a.id);
    expect(loaded).toEqual(a);
    expect(loaded).not.toBe(a); // stored snapshot is detached from the live object
    a.title = 'changed';
    expect((await loadNotebook(a.id))?.title).toBe('A');
    await saveNotebook(a); // keeps the previous thumbnail when none is supplied
    expect((await listMeta()).find((m) => m.id === a.id)?.thumb).toBe('thumb-a');
    await deleteNotebook(a.id);
    expect(await loadNotebook(a.id)).toBeNull();
    expect((await listMeta()).map((m) => m.id)).toEqual([b.id]);
  });
});
