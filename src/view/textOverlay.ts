import type { Camera } from './camera';

/** Something whose text is typed in place: how its text box looks, and what to do with the text. */
export interface TextJob {
  /** The note or callout being edited. */
  id: string;
  text: string;
  className: string;
  /** Enter finishes, and Shift+Enter starts a line. Otherwise Enter starts a line, and Mod+Enter finishes. */
  enterEnds: boolean;
  /** Puts the box where the text is, and gives it its size and look. */
  layout(el: HTMLTextAreaElement, camera: Camera): void;
  /** Records the text. */
  done(text: string): void;
}

/**
 * The text box for typing in place, laid over the canvas where the text is.
 * Finishing (Enter or Mod+Enter, Esc, or clicking elsewhere) records one
 * command, which is up to the job.
 */
export class TextOverlay {
  private el: HTMLTextAreaElement | null = null;
  private job: TextJob | null = null;

  constructor(
    private host: HTMLElement,
    private camera: () => Camera,
    /** Called after the text is committed or dropped. */
    private onDone: () => void,
  ) {}

  /** What is being edited, if anything (the renderer leaves its text out). */
  get editingId(): string | null {
    return this.job?.id ?? null;
  }

  open(job: TextJob): void {
    if (this.el) this.commit();
    this.job = job;
    const el = document.createElement('textarea');
    el.className = `text-overlay ${job.className}`;
    el.dataset.testid = 'text-overlay';
    el.spellcheck = false;
    el.value = job.text;
    el.addEventListener('input', () => this.layout());
    el.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape' || (e.key === 'Enter' && ((job.enterEnds && !e.shiftKey) || mod))) {
        e.preventDefault();
        this.commit();
      }
      e.stopPropagation();
    });
    // Keep pointer presses inside the box from reaching the canvas.
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el = el;
    this.host.appendChild(el);
    this.layout();
    // Focus once the click that opened the box is over (the canvas takes focus on press).
    setTimeout(() => {
      if (this.el !== el) return;
      el.focus();
      el.select();
      el.addEventListener('blur', () => this.commit());
    }, 0);
  }

  /** Keeps the box over its text as the view pans and zooms. */
  layout(): void {
    if (this.el && this.job) this.job.layout(this.el, this.camera());
  }

  /** Records the typed text (if it changed) and closes the box. */
  commit(): void {
    const { el, job } = this;
    if (!el || !job) return;
    this.el = null;
    this.job = null;
    const text = el.value.replace(/\s+$/, '');
    el.remove();
    job.done(text);
    this.onDone();
  }

  destroy(): void {
    this.el?.remove();
    this.el = null;
    this.job = null;
  }
}
