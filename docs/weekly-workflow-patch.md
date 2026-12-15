# Weekly refresh: add the Wikimedia Commons photo report

Applied: `.github/workflows/refresh-catalogue.yml` now reports
Wikimedia Commons candidates alongside the Open Beauty Facts ones
(report-only, `continue-on-error`), listing them in the refresh pull
request or the run's step summary. The exact edits are kept below as a
fallback for any route where the workflow file itself cannot be pushed
and has to be edited in the browser on github.com instead: if the
workflow in the repository has no "Report Wikimedia Commons photo
candidates" step, apply the three edits; if it does, nothing here
needs doing.

## Before you start

The steps below anchor on the weekly version of the workflow. If the
file in the repository still says "Monthly" at the top and has the
cron `"17 4 1 * *"`, apply `docs/refresh-catalogue-workflow.patch`
first (`git apply docs/refresh-catalogue-workflow.patch`, or paste the
patched file into github.com), then make these three edits on top.
The weekly version is the one with cron `"17 4 * * 1"`,
`timeout-minutes: 20`, and a "Refresh catalogue from open sources"
step.

The Commons step is report-only, exactly like the Open Beauty Facts
step: it writes nothing, so the `git diff` and `git add` path lists in
the pull-request step do not change. It is `continue-on-error` because
Commons rate-limited the scan with HTTP 429 on 13 December 2026; a
failed report must not fail the catalogue refresh. The scan took
about three minutes for 3,031 licensed files on 13 December 2026, well
inside the job's 20-minute timeout.

## Edit 1: the Commons report step

In `.github/workflows/refresh-catalogue.yml`, find this block:

```yaml
      - name: Report Open Beauty Facts photo candidates
        run: npm run photos:open | tee /tmp/photo-candidates.txt
        continue-on-error: true
      - name: Regenerate photo coverage
```

Insert the Commons step between the Open Beauty Facts step and
"Regenerate photo coverage", so the block reads:

```yaml
      - name: Report Open Beauty Facts photo candidates
        run: npm run photos:open | tee /tmp/photo-candidates.txt
        continue-on-error: true
      # Wikimedia Commons candidates are reported, never auto-applied:
      # file titles rarely state brand, name and concentration
      # unambiguously, so a human reviews the candidates listed in the
      # pull request before applying by id and file title.
      - name: Report Wikimedia Commons photo candidates
        run: npm run photos:commons | tee /tmp/commons-candidates.txt
        continue-on-error: true
      - name: Regenerate photo coverage
```

## Edit 2: show candidates when nothing else changed

In the "Open pull request if the data changed" step, find:

```yaml
            echo "Catalogue and photos unchanged."
            cat /tmp/photo-candidates.txt >> "$GITHUB_STEP_SUMMARY" || true
            exit 0
```

Add the Commons report to the step summary, so candidates are visible
even in a week when the catalogue itself did not change:

```yaml
            echo "Catalogue and photos unchanged."
            cat /tmp/photo-candidates.txt >> "$GITHUB_STEP_SUMMARY" || true
            cat /tmp/commons-candidates.txt >> "$GITHUB_STEP_SUMMARY" || true
            exit 0
```

## Edit 3: list candidates in the pull request body

In the same step, find the end of the Open Beauty Facts section of
the pull request body:

```yaml
            echo "## Open Beauty Facts candidates (review before applying)"
            echo "Contributor photos are CC BY-SA 3.0 but are often box-only. Visually check each candidate, then apply reviewed ids with: node scripts/photo-feed/open-sources.mjs --apply --only <id,...>"
            echo '```'
            cat /tmp/photo-candidates.txt
            echo '```'
          } > /tmp/pr-body.md
```

Insert the Commons section before the closing brace:

```yaml
            echo "## Open Beauty Facts candidates (review before applying)"
            echo "Contributor photos are CC BY-SA 3.0 but are often box-only. Visually check each candidate, then apply reviewed ids with: node scripts/photo-feed/open-sources.mjs --apply --only <id,...>"
            echo '```'
            cat /tmp/photo-candidates.txt
            echo '```'
            echo "## Wikimedia Commons candidates (review before applying)"
            echo "Commons files are CC0, public domain, CC BY or CC BY-SA per file, but titles rarely state the concentration. Visually check each candidate against the entry's concentration, then apply reviewed files with: node scripts/photo-feed/commons.mjs --apply --only <id>=<File:Title> and record the rest with --reject-only --reject \"<id>|<File:Title>|<reason>\""
            echo '```'
            cat /tmp/commons-candidates.txt
            echo '```'
          } > /tmp/pr-body.md
```

## Check it worked

1. Commit the workflow change on github.com.
2. Run the workflow once by hand: Actions → Refresh catalogue →
   Run workflow.
3. The run log should show a "Report Wikimedia Commons photo
   candidates" step ending with a line like
   `Licensed files scanned 3031; candidates 0` (the counts move as
   Commons and the catalogue grow; candidates already reviewed and
   rejected are not re-proposed).
4. If the run opens a pull request, its body should end with the
   "Wikimedia Commons candidates" section. If nothing changed, the
   same report should appear in the run's step summary instead.
5. A Commons HTTP 429 in that step is acceptable: the step is marked
   failed but the job still succeeds and the catalogue refresh is
   unaffected. Candidates simply wait for the next weekly run.
