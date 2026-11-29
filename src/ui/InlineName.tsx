import { useEffect, useRef } from 'preact/hooks';

/**
 * A name that turns into a text box on double-click. Enter or leaving the
 * box finishes (empty names are ignored); Esc cancels.
 */
export function InlineName(props: { name: string; editing: boolean; testId?: string; onStart: () => void; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (props.editing) {
      done.current = false;
      ref.current?.focus();
      ref.current?.select();
    }
  }, [props.editing]);

  if (!props.editing) {
    return (
      <span
        class="inline-name"
        data-testid={props.testId}
        onDblClick={(e) => {
          e.stopPropagation();
          props.onStart();
        }}
      >
        {props.name}
      </span>
    );
  }
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    const v = value?.trim() ?? '';
    props.onDone(v && v !== props.name ? v : null);
  };
  return (
    <input
      ref={ref}
      class="inline-input"
      data-testid={props.testId ? `${props.testId}-input` : undefined}
      defaultValue={props.name}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish((e.currentTarget as HTMLInputElement).value);
        else if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish((e.currentTarget as HTMLInputElement).value)}
    />
  );
}
