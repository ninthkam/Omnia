import { useEffect, useState } from 'preact/hooks';
import type { TabPresence } from '../storage/tabPresence';
import { useSubscribe } from './useSubscribe';

/**
 * A warning while Omnia is open in another tab: both save to the same place
 * in this browser, and the tab that saves last wins. It can be dismissed,
 * and comes back if another tab opens later.
 */
export function OtherTabWarning(props: { presence: TabPresence }) {
  useSubscribe(props.presence);
  const others = props.presence.otherTabs;
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (others === 0) setDismissed(false);
  }, [others]);
  if (others === 0 || dismissed) return null;
  return (
    <div class="tab-warning" role="alert" data-testid="other-tab-warning">
      <span class="tab-warning-icon" aria-hidden="true">
        !
      </span>
      <span>
        <strong>Omnia is open in {others === 1 ? 'another tab' : `${others} other tabs`}.</strong> All tabs autosave to the same place in this browser, so the
        one that saves last wins. Keep editing in one tab only.
      </span>
      <button type="button" class="icon-btn" aria-label="Dismiss" data-testid="other-tab-dismiss" onClick={() => setDismissed(true)}>
        ×
      </button>
    </div>
  );
}
