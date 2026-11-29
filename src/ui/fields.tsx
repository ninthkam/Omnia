import type { ComponentChildren } from 'preact';

export function Section(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="section">
      <h3>{props.title}</h3>
      {props.children}
    </section>
  );
}

export function Row(props: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="row" title={props.hint}>
      <span class="row-label">{props.label}</span>
      <div class="row-control">{props.children}</div>
    </div>
  );
}

/** Commits on change (Enter or leaving the field). Invalid input snaps back. */
export function NumberField(props: {
  value: number | null;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  suffix?: string;
  testId?: string;
  onCommit: (v: number | null) => void;
}) {
  const shown = props.value === null ? '' : String(props.value);
  return (
    <span class="number-field">
      <input
        type="number"
        data-testid={props.testId}
        value={shown}
        min={props.min}
        max={props.max}
        step={props.step ?? 'any'}
        placeholder={props.placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
        }}
        onChange={(e) => {
          const el = e.currentTarget as HTMLInputElement;
          const text = el.value.trim();
          if (text === '' && props.allowEmpty) return props.onCommit(null);
          const v = Number(text);
          const ok =
            text !== '' &&
            Number.isFinite(v) &&
            (props.min === undefined || v >= props.min) &&
            (props.max === undefined || v <= props.max);
          if (ok) props.onCommit(v);
          else el.value = shown;
        }}
      />
      {props.suffix && <span class="suffix">{props.suffix}</span>}
    </span>
  );
}

/** Live preview while dragging, one commit (one undo step) on release. */
export function SliderField(props: {
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  testId?: string;
  onPreview: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <span class="slider-field">
      <input
        type="range"
        data-testid={props.testId}
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onInput={(e) => props.onPreview(Number((e.currentTarget as HTMLInputElement).value))}
        onChange={() => props.onCommit()}
      />
      <span class="slider-value">{props.format ? props.format(props.value) : props.value}</span>
    </span>
  );
}

export function Segmented<T extends string | number>(props: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  testId?: string;
  onChange: (v: T) => void;
}) {
  return (
    <span class="segmented" data-testid={props.testId}>
      {props.options.map((o) => (
        <button
          type="button"
          class={o.value === props.value ? 'on' : ''}
          title={o.hint}
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}

export function Toggle(props: { checked: boolean; testId?: string; onChange: (v: boolean) => void }) {
  return (
    <input
      type="checkbox"
      class="toggle"
      data-testid={props.testId}
      checked={props.checked}
      onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)}
    />
  );
}

/** Colour picker: live preview while picking, one commit when the picker closes. */
export function ColorField(props: {
  value: string;
  isDefault: boolean;
  onPreview: (v: string) => void;
  onCommit: () => void;
  onReset: () => void;
}) {
  return (
    <span class="color-field">
      <input
        type="color"
        value={props.value}
        onInput={(e) => props.onPreview((e.currentTarget as HTMLInputElement).value)}
        onChange={() => props.onCommit()}
      />
      <span class="color-hex">{props.value}</span>
      {props.isDefault ? (
        <span class="muted">theme</span>
      ) : (
        <button type="button" class="link" onClick={props.onReset} title="Use the theme's colour">
          reset
        </button>
      )}
    </span>
  );
}

/** Text that commits when you press Enter or leave the field; Esc puts it back. */
export function TextField(props: { value: string; placeholder?: string; testId?: string; onCommit: (v: string) => void }) {
  return (
    <input
      type="text"
      class="text-field"
      data-testid={props.testId}
      value={props.value}
      placeholder={props.placeholder}
      onKeyDown={(e) => {
        const el = e.currentTarget as HTMLInputElement;
        if (e.key === 'Enter') el.blur();
        if (e.key === 'Escape') {
          el.value = props.value;
          el.blur();
        }
      }}
      onChange={(e) => {
        const v = (e.currentTarget as HTMLInputElement).value.trim();
        if (v !== props.value) props.onCommit(v);
      }}
    />
  );
}

/** Multi-line notes; commits when you leave the field. */
export function TextArea(props: { value: string; placeholder?: string; testId?: string; onCommit: (v: string) => void }) {
  return (
    <textarea
      class="text-area"
      rows={3}
      data-testid={props.testId}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => {
        const v = (e.currentTarget as HTMLTextAreaElement).value;
        if (v !== props.value) props.onCommit(v);
      }}
    />
  );
}

/** Tags as chips: type and press Enter (or comma) to add, × to remove. */
export function TagsField(props: { tags: string[]; testId?: string; onCommit: (tags: string[]) => void }) {
  const add = (el: HTMLInputElement) => {
    const extra = el.value
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t && !props.tags.includes(t));
    el.value = '';
    if (extra.length) props.onCommit([...props.tags, ...extra]);
  };
  return (
    <span class="tags-field" data-testid={props.testId}>
      {props.tags.map((t) => (
        <span class="tag">
          {t}
          <button type="button" class="tag-x" title={`Remove ${t}`} onClick={() => props.onCommit(props.tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        class="tag-input"
        placeholder="add tag"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(e.currentTarget as HTMLInputElement);
          }
        }}
        onBlur={(e) => add(e.currentTarget as HTMLInputElement)}
      />
    </span>
  );
}

/**
 * Colour with the theme's palette as swatches, a picker for any colour and a
 * hex box. `inheritedLabel` names what an unset colour falls back to; leave
 * it empty for a colour that is always set (no "use ..." link).
 */
export function PaletteColorField(props: {
  value: string | null;
  shown: string;
  palette: readonly string[];
  inheritedLabel: string;
  testId?: string;
  onPreview: (v: string) => void;
  onCommit: (v: string | null) => void;
  onCommitPreview: () => void;
}) {
  return (
    <div class="palette-field" data-testid={props.testId}>
      <div class="swatches">
        {props.palette.map((c) => (
          <button
            type="button"
            class={`swatch ${props.value?.toLowerCase() === c.toLowerCase() ? 'on' : ''}`}
            style={{ background: c }}
            title={c}
            aria-label={`Colour ${c}`}
            onClick={() => props.onCommit(c)}
          />
        ))}
      </div>
      <div class="palette-row">
        <input
          type="color"
          value={props.shown}
          onInput={(e) => props.onPreview((e.currentTarget as HTMLInputElement).value)}
          onChange={() => props.onCommitPreview()}
        />
        <input
          type="text"
          class="hex"
          value={props.shown}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          }}
          onChange={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            const v = el.value.trim();
            if (/^#?[0-9a-f]{6}$/i.test(v)) props.onCommit((v.startsWith('#') ? v : `#${v}`).toLowerCase());
            else el.value = props.shown;
          }}
        />
        {!props.inheritedLabel ? null : props.value === null ? (
          <span class="muted">{props.inheritedLabel}</span>
        ) : (
          <button type="button" class="link" onClick={() => props.onCommit(null)}>
            use {props.inheritedLabel}
          </button>
        )}
      </div>
    </div>
  );
}
