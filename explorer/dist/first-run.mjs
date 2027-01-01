// First-run checklist, computed from what is already on the device.
//
// Nothing here is stored beyond a dismissed flag: progress is derived from
// the collection, journal, wishlist and saved discoveries every render, so
// it can never drift from the real data, needs no account, and works
// offline and signed out. A user who already has bottles, wears and a
// saved scent never sees it.

export const firstRunKey = 'sillage-first-run-v1';

const count = value => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

export function firstRunSteps(counts = {}) {
  const { collection = 0, journal = 0, wishlist = 0, saved = 0 } =
    counts && typeof counts === 'object' ? counts : {};
  return [
    {
      id: 'add-bottle',
      label: 'Add your first bottle',
      detail: 'From the catalogue, or manually if it is unlisted.',
      view: 'explore',
      done: count(collection) > 0,
    },
    {
      id: 'log-wear',
      label: "Log today's wear",
      detail: 'Ten seconds now; insights and better picks later.',
      view: 'collection',
      done: count(journal) > 0,
    },
    {
      id: 'save-scent',
      label: 'Save a scent for later',
      detail: 'Bookmark a discovery or add one to your wishlist.',
      view: 'explore',
      done: count(wishlist) + count(saved) > 0,
    },
  ];
}

export function firstRunState(counts = {}, dismissed = false) {
  const steps = firstRunSteps(counts);
  const doneCount = steps.filter(step => step.done).length;
  const complete = doneCount === steps.length;
  return { steps, doneCount, total: steps.length, complete, visible: !dismissed && !complete };
}

// Only the exact stored value counts as dismissed; anything else (missing,
// corrupt, from a future version) leaves the checklist available.
export function firstRunDismissed(stored) {
  return stored === 'dismissed';
}
