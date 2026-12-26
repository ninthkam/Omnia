import { useEffect, useRef, useState } from "preact/hooks";
import { DEFAULT_KEYMAP, shortcutLabel, type ActionId } from "../input/keymap";
import { IS_MAC } from "../input/platform";
import { SHORTCUT_GROUPS, TOUR, type TourSlide } from "../tutorial/tour";
import { LATEST_WHATS_NEW, tokenize, unseenWhatsNew, SHOWN_WHATS_NEW } from "../tutorial/whatsNew";
import {
  LOGO_HEIGHT,
  LOGO_LETTERS,
  LOGO_O_L,
  LOGO_O_SQUARE,
  LOGO_WIDTH,
} from "./logo";

/**
 * Slide pictures are written from the site root ('/tour/map.png'); the app
 * may be served from a sub-path (GitHub Pages: '/Omnia/'), so prefix the base.
 */
export const publicUrl = (path: string) =>
  path.startsWith("/") ? import.meta.env.BASE_URL + path.slice(1) : path;

/**
 * A slide's picture. Each slide gets its own element (keyed by picture), so
 * the previous slide's picture is never left on screen while the next one
 * downloads: the frame stays empty until it arrives, then fades in.
 */
function SlidePicture(props: { src: string; alt: string; testId: string }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  return (
    <div class="wn-image" data-testid={`${props.testId}-picture`} data-state={state}>
      {state === "failed" ? (
        <p class="wn-image-failed">This picture could not be loaded. Check your connection and reopen the tour.</p>
      ) : (
        <img
          src={props.src}
          alt={props.alt}
          class={state === "loaded" ? "loaded" : ""}
          // A picture already in the cache can finish before the handlers run.
          ref={(img) => {
            if (img?.complete && img.naturalWidth > 0 && state === "loading") setState("loaded");
          }}
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
        />
      )}
    </div>
  );
}

interface Chapter {
  id: string;
  title: string;
  slides: TourSlide[];
}

/**
 * What each build step added, a chapter for each step. Opens at the first
 * step not seen in this browser, or at the newest.
 */
export function WhatsNew(props: { seen: string | null; onClose: () => void }) {
  const [start] = useState(() => (unseenWhatsNew(props.seen)[0] ?? LATEST_WHATS_NEW).id);
  return (
    <SlideShow
      kicker="What's new"
      chapters={SHOWN_WHATS_NEW.map((e) => ({ ...e, title: e.title.replace(/^What's new: ./, (m) => m.at(-1)!.toUpperCase()) }))}
      start={start}
      testId="whats-new"
      onClose={props.onClose}
    />
  );
}

/** The Tour of Omnia: every feature, in chapters. `start` opens it at a chapter, or at the shortcut table ('shortcuts'). */
export function Tour(props: { onClose: () => void; start?: string }) {
  return (
    <SlideShow
      kicker="Tour of Omnia"
      chapters={TOUR}
      testId="tour"
      start={props.start}
      onClose={props.onClose}
    />
  );
}

/**
 * A slideshow popup. With several chapters, a list down the side jumps
 * between them and Next runs on into the next chapter. Arrow keys or the
 * buttons move between slides; Esc closes.
 */
function SlideShow(props: {
  kicker: string;
  chapters: readonly Chapter[];
  testId: string;
  start?: string;
  onClose: () => void;
}) {
  const { chapters, testId } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const flat = chapters.flatMap((c, ci) =>
    c.slides.map((s, si) => ({ slide: s, chapter: ci, inChapter: si })),
  );
  const startAt = Math.max(
    0,
    flat.findIndex((f) =>
      props.start === "shortcuts"
        ? f.slide.shortcuts === true
        : chapters[f.chapter]!.id === props.start,
    ),
  );
  const [index, setIndex] = useState(props.start ? startAt : 0);
  const at = flat[index]!;
  const chapter = chapters[at.chapter]!;
  const slide = at.slide;
  const last = index === flat.length - 1;
  const several = chapters.length > 1;

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // Fetch every picture up front, starting from the slide shown, so stepping
  // through is instant instead of waiting on each download.
  useEffect(() => {
    const order = [...flat.slice(index), ...flat.slice(0, index)];
    const srcs = new Set(order.flatMap((f) => (f.slide.image ? [publicUrl(f.slide.image)] : [])));
    const loading = [...srcs].map((src) => {
      const img = new Image();
      img.src = src;
      return img;
    });
    return () => loading.forEach((img) => (img.src = ""));
  }, []);

  // The list is longer than the popup: keep the open chapter in sight.
  useEffect(() => {
    ref.current!.querySelector(".wn-chapter.on")?.scrollIntoView({ block: "nearest" });
  }, [at.chapter]);

  const go =(i: number) => setIndex(Math.max(0, Math.min(flat.length - 1, i)));
  const firstOf = (ci: number) => flat.findIndex((f) => f.chapter === ci);

  return (
    <dialog
      ref={ref}
      class={`whats-new ${several ? "chaptered" : ""}`}
      data-testid={testId}
      aria-labelledby={`${testId}-title`}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(index + 1);
        else if (e.key === "ArrowLeft") go(index - 1);
        else return;
        e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === ref.current) props.onClose(); // click on the backdrop
      }}
    >
      {several && (
        <nav class="wn-chapters" aria-label="Chapters">
          <div class="wn-chapters-title">{props.kicker}</div>
          {chapters.map((c, ci) => (
            <button
              type="button"
              class={`wn-chapter ${ci === at.chapter ? "on" : ""}`}
              data-testid={`${testId}-chapter`}
              aria-current={ci === at.chapter}
              onClick={() => go(firstOf(ci))}
            >
              <span class="wn-chapter-no">{ci + 1}</span>
              {c.title}
            </button>
          ))}
        </nav>
      )}
      <div class="wn-inner">
        <header class="wn-head">
          <span class="wn-kicker" id={`${testId}-title`}>
            {several ? `${at.chapter + 1} · ${chapter.title}` : props.kicker}
          </span>
          <button
            type="button"
            class="icon-btn"
            data-testid={`${testId}-close`}
            aria-label="Close"
            onClick={props.onClose}
          >
            ×
          </button>
        </header>
        {slide.logo && (
          <div class="wn-image wn-logo">
            <Logo />
          </div>
        )}
        {slide.image && (
          <SlidePicture
            key={slide.image}
            src={publicUrl(slide.image)}
            alt={slide.imageAlt ?? ""}
            testId={testId}
          />
        )}
        <h2 class="wn-title" data-testid={`${testId}-slide-title`}>
          {slide.title}
        </h2>
        <SlideBody lines={slide.body} short={slide.shortcuts} />
        {slide.shortcuts && <Shortcuts />}
        <footer class="wn-foot">
          <div class="wn-dots" role="tablist" aria-label="Slides">
            {chapter.slides.map((s, si) => (
              <button
                type="button"
                role="tab"
                class={`wn-dot ${si === at.inChapter ? "on" : ""}`}
                aria-selected={si === at.inChapter}
                aria-label={s.title}
                title={s.title}
                onClick={() => go(firstOf(at.chapter) + si)}
              />
            ))}
          </div>
          <span class="muted wn-count">
            {at.inChapter + 1} of {chapter.slides.length}
          </span>
          <button
            type="button"
            class="btn"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            Back
          </button>
          <button
            type="button"
            class="btn primary"
            data-testid={`${testId}-next`}
            autofocus
            onClick={() => (last ? props.onClose() : go(index + 1))}
          >
            {last
              ? "Done"
              : several && at.inChapter === chapter.slides.length - 1
                ? "Next chapter"
                : "Next"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/** The Omnia logo (the same shapes as the splash screen). */
export function Logo() {
  const pad = 10;
  return (
    <svg
      class="logo"
      viewBox={`${-pad} ${-pad} ${LOGO_WIDTH + pad * 2} ${LOGO_HEIGHT + pad * 2}`}
      role="img"
      aria-label="Omnia"
    >
      <path d={LOGO_O_L} />
      <path d={LOGO_O_SQUARE} />
      {LOGO_LETTERS.map((l) => (
        <path d={l.d} fill-rule="evenodd" />
      ))}
    </svg>
  );
}

/** Every shortcut, from the keymap, in groups. */
function Shortcuts() {
  // Two columns: each group goes into the shorter one.
  const cols: (typeof SHORTCUT_GROUPS)[] = [[], []];
  const size = [0, 0];
  for (const g of SHORTCUT_GROUPS) {
    const c = size[0]! <= size[1]! ? 0 : 1;
    cols[c]!.push(g);
    size[c]! += g.rows.length + 2;
  }
  return (
    <div class="wn-shortcuts" data-testid="shortcut-table">
      {cols.map((col) => (
        <div>
          {col.map((g) => (
            <section>
              <h3>{g.title}</h3>
              <dl>
                {g.rows.map((r) => (
                  <div class="wn-shortcut">
                    <dt>{r.label}</dt>
                    <dd>
                      {r.keys
                        ? r.keys
                            .split(/\s{2,}/)
                            .map((k) => (
                              <kbd>
                                {k.replace(/Mod\+/g, IS_MAC ? "⌘" : "Ctrl+")}
                              </kbd>
                            ))
                        : r.actions!.map((a) => (
                            <kbd>
                              {shortcutLabel(DEFAULT_KEYMAP, a, IS_MAC)}
                            </kbd>
                          ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}

function SlideBody(props: { lines: string[]; short?: boolean }) {
  const paras = props.lines.filter((l) => !l.startsWith("- "));
  const bullets = props.lines
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2));
  return (
    <div class={`wn-body ${props.short ? "short" : ""}`}>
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
        t.kind === "text" ? (
          t.text
        ) : (
          <kbd>
            {t.kind === "key"
              ? keyText(t.text)
              : shortcutLabel(DEFAULT_KEYMAP, t.action as ActionId, IS_MAC)}
          </kbd>
        ),
      )}
    </>
  );
}

/** "Mod" is Cmd on Mac and Ctrl elsewhere. */
function keyText(text: string): string {
  return text === "Mod" ? (IS_MAC ? "⌘" : "Ctrl") : text;
}
