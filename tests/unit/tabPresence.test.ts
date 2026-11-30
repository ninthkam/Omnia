import { afterEach, describe, expect, it } from 'vitest';
import { FORGET_MS, TabPresence } from '../../src/storage/tabPresence';

const settle = () => new Promise((r) => setTimeout(r, 30));

describe('tabs open on the same autosave', () => {
  const open: TabPresence[] = [];
  const tab = (store = 'test', now?: () => number) => {
    const t = new TabPresence(store, now);
    open.push(t);
    return t;
  };
  afterEach(() => {
    for (const t of open.splice(0)) t.close();
  });

  it('each tab learns of the others as they open and close', async () => {
    const a = tab();
    await settle();
    expect(a.otherTabs).toBe(0);
    const b = tab();
    await settle();
    expect(a.otherTabs).toBe(1);
    expect(b.otherTabs).toBe(1); // a answered b's hello
    const c = tab();
    await settle();
    expect([a.otherTabs, b.otherTabs, c.otherTabs]).toEqual([2, 2, 2]);
    let changes = 0;
    a.subscribe(() => changes++);
    c.close();
    await settle();
    expect([a.otherTabs, b.otherTabs]).toEqual([1, 1]);
    expect(changes).toBe(1);
  });

  it('only tabs on the same store count (the stress map has its own)', async () => {
    const a = tab('omnia');
    tab('omnia-stress');
    await settle();
    expect(a.otherTabs).toBe(0);
  });

  it('a tab not heard from for a while is forgotten', async () => {
    let t = 0;
    const a = tab('test', () => t);
    const b = tab('test', () => t);
    await settle();
    expect(a.otherTabs).toBe(1);
    // b goes quiet without saying goodbye (as if it crashed).
    (b as any).channel.close();
    (b as any).channel = null;
    t = FORGET_MS + 1;
    a.tick();
    expect(a.otherTabs).toBe(0);
  });
});
