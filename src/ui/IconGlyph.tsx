import { glyphPath } from '../icons/glyphs';

/** An icon glyph as inline SVG (the same shapes as on the map). */
export function IconGlyph(props: { kind: string; size?: number; color?: string }) {
  const size = props.size ?? 18;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" class="icon-glyph">
      <path d={glyphPath(props.kind)} fill={props.color ?? 'currentColor'} />
    </svg>
  );
}
