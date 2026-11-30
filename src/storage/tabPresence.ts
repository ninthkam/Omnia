/**
 * Knows whether Omnia is open in other tabs of this browser. Every tab
 * autosaves to the same place, so the tab that saves last wins; this lets
 * each tab warn while another is open.
 *
 * Tabs talk over a BroadcastChannel named after the autosave store: a tab
 * says hello when it opens (the others answer), repeats it every few
 * seconds, and says goodbye when it closes. A tab not heard from for a while
 * (it crashed, or the computer slept) is forgotten.
 */

type Message = { kind: 'hello' | 'here' | 'bye'; id: string };

export const HEARTBEAT_MS = 5000;
export const FORGET_MS = 15000;

export class TabPresence {
  readonly id = Math.random().toString(36).slice(2);
  private channel: BroadcastChannel | null;
  private others = new Map<string, number>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    store: string,
    private now: () => number = () => Date.now(),
  ) {
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`omnia-tabs:${store}`) : null;
    if (!this.channel) return;
    this.channel.onmessage = (e: MessageEvent<Message>) => this.receive(e.data);
    this.send('hello');
    this.timer = setInterval(() => this.tick(), HEARTBEAT_MS);
  }

  /** How many other tabs have Omnia open on the same autosave. */
  get otherTabs(): number {
    return this.others.size;
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Says goodbye (when the tab closes) and stops listening. */
  close(): void {
    if (!this.channel) return;
    this.send('bye');
    if (this.timer) clearInterval(this.timer);
    this.channel.close();
    this.channel = null;
  }

  /** Sends the heartbeat and forgets tabs not heard from lately. */
  tick(): void {
    this.send('here');
    const cutoff = this.now() - FORGET_MS;
    let changed = false;
    for (const [id, seen] of this.others) {
      if (seen < cutoff) {
        this.others.delete(id);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private receive(m: Message): void {
    if (!m || m.id === this.id) return;
    const had = this.others.size;
    if (m.kind === 'bye') this.others.delete(m.id);
    else {
      this.others.set(m.id, this.now());
      // A new tab: answer so it knows about this one straight away.
      if (m.kind === 'hello') this.send('here');
    }
    if (this.others.size !== had) this.emit();
  }

  private send(kind: Message['kind']): void {
    this.channel?.postMessage({ kind, id: this.id } satisfies Message);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
