import { themedRoomColors } from '../render/rooms';
import { iconColor } from '../render/items';
import { THEMES } from '../themes';
import type { Theme } from '../themes/theme';

/** A small picture of a theme, drawn from its data: two touching rooms, a door and an icon. */
export function ThemeSwatch(props: { theme: Theme }) {
  const t = props.theme;
  const a = themedRoomColors(t, t.regionPalette[0] ?? t.room.color);
  const b = themedRoomColors(t, t.regionPalette[1] ?? t.room.color);
  const ow = t.room.outlineWidth;
  const r = Math.min(t.room.cornerRadius, 3);
  const room = (x: number, y: number, w: number, h: number, c: { fill: string; stroke: string }) => (
    <>
      {t.room.glow && ow > 0 && (
        <rect x={x} y={y} width={w} height={h} rx={r} fill="none" stroke={c.stroke} stroke-width={ow + t.room.glow.width * 0.6} opacity={t.room.glow.opacity * 1.6} />
      )}
      <rect x={x} y={y} width={w} height={h} rx={r} fill={c.fill} fill-opacity={t.room.fillOpacity} stroke={ow > 0 ? c.stroke : 'none'} stroke-width={ow} />
    </>
  );
  return (
    <svg viewBox="0 0 76 44" width="76" height="44" aria-hidden="true">
      <rect width="76" height="44" fill={t.canvas.background} />
      {room(7, 9, 31, 26, a)}
      {room(38, 15, 31, 17, b)}
      {t.wall && <line x1="38" y1="15" x2="38" y2="32" stroke={t.wall.color} stroke-width={Math.min(2, t.wall.width)} />}
      <line x1="69" y1="20" x2="69" y2="27" stroke={t.canvas.background} stroke-width={t.door.thickness * 0.6 + 1} />
      <line x1="69" y1="20" x2="69" y2="27" stroke={t.door.color} stroke-width={t.door.thickness * 0.6} />
      <circle cx="22.5" cy="22" r={3.2 * t.icon.scale + 0.6} fill={iconColor({ kind: 'save', color: null }, t)} stroke={t.icon.halo} stroke-width="1.2" />
    </svg>
  );
}

/** Pick one of the installed themes. */
export function ThemePicker(props: { value: string; testId?: string; onChange: (id: string) => void }) {
  return (
    <div class="theme-picker" role="radiogroup" aria-label="Theme" data-testid={props.testId}>
      {THEMES.map((t) => (
        <button
          type="button"
          role="radio"
          aria-checked={t.id === props.value}
          class={`theme-card ${t.id === props.value ? 'on' : ''}`}
          data-testid={`theme-${t.id}`}
          title={t.name}
          onClick={() => props.onChange(t.id)}
        >
          <ThemeSwatch theme={t} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}
