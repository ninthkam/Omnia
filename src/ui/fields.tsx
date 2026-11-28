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
