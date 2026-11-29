import { useEffect, useRef } from 'preact/hooks';

export type MenuItem =
  | { label: string; shortcut?: string; disabled?: boolean; danger?: boolean; testId?: string; onClick: () => void }
  | 'separator';

/**
 * A small pop-up menu at a page position. Clicking an item, clicking
 * elsewhere or pressing Esc closes it.
 */
export function Menu(props: { x: number; y: number; items: MenuItem[]; testId?: string; onClose: () => void; above?: boolean; header?: preact.ComponentChildren; anchor?: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      // A press on the button that opened the menu is left to that button (it toggles the menu).
      if (!ref.current?.contains(e.target as Node) && !props.anchor?.contains(e.target as Node)) props.onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        props.onClose();
      }
    };
    // Wait for the click that opened the menu to finish.
    const t = setTimeout(() => window.addEventListener('pointerdown', down, true));
    window.addEventListener('keydown', key, true);
    ref.current?.querySelector<HTMLButtonElement>('button[role=menuitem]:not([disabled])')?.focus({ preventScroll: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  // Preact does not add "px" to numbers.
  const style = props.above ? { left: `${props.x}px`, bottom: `${window.innerHeight - props.y}px` } : { left: `${props.x}px`, top: `${props.y}px` };
  return (
    <div ref={ref} class="menu" role="menu" style={style} data-testid={props.testId}>
      {props.header}
      {props.items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} class="menu-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            class={item.danger ? 'danger' : ''}
            disabled={item.disabled}
            data-testid={item.testId}
            onClick={() => {
              props.onClose();
              item.onClick();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
