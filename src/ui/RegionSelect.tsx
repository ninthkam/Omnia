import { regionTree } from '../model/regions';
import type { Region } from '../model/types';

/** A dropdown of regions in tree order, indented by depth. */
export function RegionSelect(props: {
  regions: readonly Region[];
  value: string | null;
  noneLabel: string;
  /** Regions that may not be chosen (for example a region's own children). */
  exclude?: ReadonlySet<string>;
  mixed?: boolean;
  testId?: string;
  onChange: (id: string | null) => void;
}) {
  return (
    <select
      class="select"
      data-testid={props.testId}
      value={props.mixed ? '__mixed' : (props.value ?? '')}
      onChange={(e) => {
        const v = (e.currentTarget as HTMLSelectElement).value;
        if (v !== '__mixed') props.onChange(v === '' ? null : v);
      }}
    >
      {props.mixed && <option value="__mixed">(several)</option>}
      <option value="">{props.noneLabel}</option>
      {regionTree(props.regions)
        .filter(({ region }) => !props.exclude?.has(region.id))
        .map(({ region, depth }) => (
          <option value={region.id}>
            {'   '.repeat(depth)}
            {region.name}
          </option>
        ))}
    </select>
  );
}
