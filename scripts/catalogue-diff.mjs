// Diffing two catalogue snapshots: what a refresh actually changed.
//
// The monthly/weekly refresh opens a pull request; this is what lets the
// PR (and the import log) say "12 new fragrances, 3 removed, 40 updated"
// instead of leaving a reviewer to read a JSON diff. "New" here means new
// to the catalogue — for a source with launch years that includes genuine
// new releases, which are also listed separately when the year says so.
//
// Pure functions only, so they are unit-tested.

const byId = (entries) => new Map(entries.map((e) => [e.id, e]));

/**
 * Compare the previous imported entries with the next ones.
 * Returns sorted id lists: added, removed, changed (same id, different
 * content) and newReleases (added entries whose launch year is the
 * current or previous year — the closest a catalogue diff gets to
 * "just launched" without a release feed).
 */
export function diffCatalogue(previous, next, { now = new Date() } = {}) {
  const before = byId(previous);
  const after = byId(next);
  const added = [];
  const changed = [];
  for (const [id, entry] of after) {
    if (!before.has(id)) added.push(id);
    else if (JSON.stringify(before.get(id)) !== JSON.stringify(entry)) changed.push(id);
  }
  const removed = [...before.keys()].filter((id) => !after.has(id));
  const thisYear = now.getFullYear();
  const newReleases = added.filter((id) => {
    const year = after.get(id)?.year;
    return Number.isInteger(year) && year >= thisYear - 1;
  });
  const sort = (xs) => xs.sort((a, b) => a.localeCompare(b));
  return {
    added: sort(added),
    removed: sort(removed),
    changed: sort(changed),
    newReleases: sort(newReleases),
  };
}

/** One-line human summary, e.g. for an import log or a PR body. */
export function summariseDiff(diff, { maxListed = 20 } = {}) {
  const parts = [
    `${diff.added.length} new`,
    `${diff.removed.length} removed`,
    `${diff.changed.length} updated`,
  ];
  let line = parts.join(", ");
  const listed = diff.newReleases.length ? diff.newReleases : diff.added;
  if (listed.length) {
    const shown = listed.slice(0, maxListed).join(", ");
    const more = listed.length > maxListed ? `, +${listed.length - maxListed} more` : "";
    line += ` (${diff.newReleases.length ? "new releases" : "new entries"}: ${shown}${more})`;
  }
  return line;
}
