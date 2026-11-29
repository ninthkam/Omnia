import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_KEYMAP, shortcutLabel, type ActionId } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { tokenize, type WhatsNewEntry } from '../tutorial/whatsNew';

/** A slideshow of the latest features. Arrow keys or the buttons move between slides; Esc closes. */
export function WhatsNew(props: { entry: WhatsNewEntry; onClose: () => void }) {
  const { entry } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const slide = entry.slides[index]!;
  const last = index === entry.slides.length - 1;

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const go = (i: number) => setIndex(Math.max(0, Math.min(entry.slides.length - 1, i)));

  return (
    <dialog
      ref={ref}
      class="whats-new"
      data-testid="whats-new"
      aria-labelledby="whats-new-title"
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(index + 1);
        else if (e.key === 'ArrowLeft') go(index - 1);
        else return;
        e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === ref.current) props.onClose(); // click on the backdrop
      }}
    >
      <div class="wn-inner">
        <header class="wn-head">
          <span class="wn-kicker" id="whats-new-title">
            {entry.title}
          </span>
          <button type="button" class="icon-btn" data-testid="whats-new-close" aria-label="Close" onClick={props.onClose}>
            ×
          </button>
        </header>
        {slide.image && (
          <div class="wn-image">
            <img src={slide.image} alt={slide.imageAlt ?? ''} />
          </div>
        )}
        <h2 class="wn-title" data-testid="whats-new-slide-title">
          {slide.title}
        </h2>
        <SlideBody lines={slide.body} />
        <footer class="wn-foot">
          <div class="wn-dots" role="tablist" aria-label="Slides">
            {entry.slides.map((s, i) => (
              <button
                type="button"
                role="tab"
                class={`wn-dot ${i === index ? 'on' : ''}`}
                aria-selected={i === index}
                aria-label={s.title}
                title={s.title}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <span class="muted wn-count">
            {index + 1} of {entry.slides.length}
          </span>
          <button type="button" class="btn" disabled={index === 0} onClick={() => go(index - 1)}>
            Back
          </button>
          <button
            type="button"
            class="btn primary"
            data-testid="whats-new-next"
            autofocus
            onClick={() => (last ? props.onClose() : go(index + 1))}
          >
            {last ? 'Done' : 'Next'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

function SlideBody(props: { lines: string[] }) {
  const paras = props.lines.filter((l) => !l.startsWith('- '));
  const bullets = props.lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
  return (
    <div class="wn-body">
      {paras.map((p) => (
        <p>
          <Rich text={p} />
        </p>
      ))}
      {bullets.length > 0 && (
        <ul>
          {bullets.map((b) => (
            <li>
              <Rich text={b} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Rich(props: { text: string }) {
  return (
    <>
      {tokenize(props.text).map((t) =>
        t.kind === 'text' ? t.text : <kbd>{t.kind === 'key' ? keyText(t.text) : shortcutLabel(DEFAULT_KEYMAP, t.action as ActionId, IS_MAC)}</kbd>,
      )}
    </>
  );
}

/** "Mod" is Cmd on Mac and Ctrl elsewhere. */
function keyText(text: string): string {
  return text === 'Mod' ? (IS_MAC ? '⌘' : 'Ctrl') : text;
}
