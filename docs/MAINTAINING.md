# Maintaining the portal

The portal reads some sources live and carries dated copies of others. This page lists which is which, how to refresh each copy, and how changes reach the public preview.

## What updates itself

| Data | Source | Refresh | Without the source |
| --- | --- | --- | --- |
| Code activity (10 repositories) | GitHub REST API, conditional requests | 5-minute cache | Last reading, then `github-snapshot.json` |
| Latest Crosslink release | GitHub releases API | 5-minute cache | Last reading, then `github-snapshot.json` |
| NSM balance | Blockchair: tip height and chain value pools | 1-minute cache | Last reading, then the ZIP 237 balance at NU7 activation |
| ZCG review queue, grants, payments, committee, verification, coinholder proposals | `governance-provider.ts` | 5-minute cache | Last reading, then `governance-data/snapshot.json` |
| ZCG grants ledger | openzcash.org API | 5-minute cache | Hidden |
| ZIPs and open ZIP pull requests | `zips-data` branch, written every 6 hours by `zips-sync.yml` | Read only when `ZIPS_DATA_URL` is set | Bundled snapshot in `src/lib/shielded-preview/zips` |
| ZCAP NU7.1 turnout | SIV public counter → `turnout-data/zcap.json` | Hourly GitHub workflow; portal reads with a 1-minute cache | Last good reading, then the dated bundled record; never zero on a failed request |

The NSM balance is scheduled issuance minus the issued supply in all chain value pools at the tip, as ZIP 237 defines it; `src/lib/shielded-preview/nsm/balance.ts` holds the subsidy rules and the published test values. The formula holds until the reissuance height (block 8,939,664); from there the balance depends on every prior block and the portal stops computing it.

The GitHub sources run without a token. Conditional requests keep unchanged repositories out of the hourly limit; if the limit is reached, the pages show the last reading and say so.

## Coinholder share counts

The coinholder card and Q1–Q5 read `/shielded-vote/v1/vote-summary/{round}` from Valar Group, with the Zcash Foundation mirror as fallback, cached for one minute. This is the share-count metric displayed by Zakura. For each question, the portal sums `options[].ballot_count`; the card sums all five question counts from that same response. It never adds consecutive snapshots, divides by 16, or treats a share as a unique person or ZEC. The provider rejects another round, duplicate or missing questions, invalid counts and unsafe integer totals; on failure it retains the last good reading with its original timestamp.

The old `248 votes` reading on 17 November 2026 came from a different measure: `createVoteChainScanner` read successful `delegate_and_cast_vote_batch`, `cast_vote_batch` and `cast_vote` events, retained each event/transaction pair once, and counted the questions included in each cast. Q1–Q5 were 243, 243, 244, 244 and 248 at the observed reading. The headline used `Math.max`, so it showed Q5's 248, not the sum of questions or a count of people. A wallet can submit multiple note bundles. The old scanner remains available for audit, but is no longer used by the turnout provider.

The share summary exposes current totals, not historical event times. The former cast-history curve and comparison with the earlier poll are therefore not shown as share history. Daily charts show the panel ballot series. Never relabel the old series as shares or fill missing share history with invented values. Final ZEC-weighted results remain separate from these participation counters.

## Hourly ZCAP turnout

`.github/workflows/zcap-sync.yml` runs at minute 47 of each hour (GitHub schedules can be delayed), independently of visitors or a local computer. It reads `https://siv.org/api/election/1794682180496/num-votes`, the endpoint SIV's own public status page uses. `num_votes` is the displayed total; the pending and invalidated counters are **not** added to it. When the API cannot answer, the collector tries the normal public status page in the runner's Chrome. It does not solve challenges or require a voter/admin login. If both reads fail, the job fails and leaves the last successful history unchanged.

Each record contains only an observation time, cumulative total and collection method. The first five records preserve the earlier manual readings. Retries in the same UTC hour replace that hour's automatic sample. An unchanged total in a later hour records a fresh observation; it adds no votes. Decreasing totals, malformed responses and histories from a different election fail for review. No identities, encrypted ballots or choices are stored. Daily additions are changes between observations, not exact vote timestamps.

Successful runs on `main` commit `zcap.json` to the separate `turnout-data` branch. The portal reads that file without a deploy. After the first successful observation at or after the poll closes (1 December 2026, 02:59 UTC), later scheduled jobs skip collection. The workflow can then be disabled from Actions.

The repository is private. On the existing Railway service, set `ZCAP_DATA_TOKEN` to a server-only GitHub token with **Contents: read** for this repository. If `ZIPS_DATA_TOKEN` already has that access, the reader reuses it; no new credential is needed. `ZCAP_DATA_URL` is optional and defaults to `https://raw.githubusercontent.com/Michae2xl/shielded-labs-portal/turnout-data/zcap.json`. Credentials are sent only to this repository on `raw.githubusercontent.com`, and redirects are rejected. Without access, the page says **Saved**, not **Hourly**. A successful history older than two hours is marked **Delayed**, except for a final post-close observation.

Deploy the application once using the normal checks and `railway up --ci`. Then run **Sync ZCAP turnout** in GitHub Actions and verify the ZCAP card says **Hourly** with the same total and timestamp as the latest history. Confirm that a later run has event `schedule`: a successful manual or push run proves collection works, but does not verify the hourly trigger. Hourly reads thereafter need no application deployment. Collector checks: `node --test scripts/zcap/sync.test.mjs` (Node 24+); server and display checks run with `npm test`.

## What needs a person

| Content | Where | How |
| --- | --- | --- |
| Blog posts and official pages | `editorial/catalog.json`, `editorial/documents.json` | `python3 scripts/shielded-preview/import-editorial.py`, or `--only <id>` to refresh one document and leave the rest |
| Articles published away from shieldedlabs.net | `editorial/linked-articles.ts` | Add an entry with a short summary and links. For the full text, paste it into `editorial/article-text/<id>.md` and run `npm run import:article-text`. The imported post replaces the entry once the site publishes an article with the same title |
| Team | `team-profiles.ts`, `TEAM_REVIEWED` in `content.ts` | Only what each person's own records show |
| Milestones | `milestones` and `MILESTONES_REVIEWED` in `content.ts` | Each entry cites its primary source; a network upgrade also points at its governance record |
| Crosslink milestones and target window | `crosslink/roadmap.json` | The one place that holds them: the Milestones page, the project page and the shared data all read it |
| Crosslink data shared with other sites | `crosslink/shared.json` | Written from the portal's own data, never by hand: `npm run export:crosslink`. Run it after an editorial import, a ZIP import or a change to the roadmap or the guide's release; a test fails until the file matches. Every link in it is a public source address |
| Polls, elections and network upgrades | `governance-data/record.json` | Update `checkedAt`; an upgrade entry may carry its own `checkedAt` |
| ZCG / Dev Fund calendar | `devFundPublished` in `governance-dev-fund.ts` | Fill questions and results only from what their authors publish |
| Crosslink guide | `crosslink-guide/` | `releaseTag` is the release the guide was last reviewed against; `instructionsTag` is the last release whose notes carry the step-by-step instructions. Downloads follow the latest release automatically. Rounds and reward totals live in `history.ts` |
| Bundled GitHub snapshot | `github-snapshot.json` | `npm run snapshot:github` (uses the GitHub CLI login) |
| Bundled ZIP snapshot | `src/lib/shielded-preview/zips` | `npm run import:zips` with a checkout of zcash/zips next to this repository |

## Alerts

`.github/workflows/source-watch.yml` runs every day and files one issue, "Source changes to review", listing:

- new posts and changed pages on shieldedlabs.net, with the import command to run;
- new posts in the forum threads the portal cites, and posts by confirmed team accounts;
- a Crosslink release newer than the one the guide summarizes;
- dated content past its schedule: Dev Fund questions and results, the governance record, the bundled ZIP snapshot.

Run the same check locally with `npm run check:sources`.

## Checks

`.github/workflows/ci.yml` runs on every pull request and push to `main`. The same commands locally:

```sh
npm run lint
npm run typecheck
npm test
npm run test:importer
npm run test:sources
npm run test:zips      # needs: python3 -m pip install -r scripts/zips/requirements.txt
npm run check:isolation
npm run build
npm run test:e2e       # after the build; needs Google Chrome installed
```

## Deploy

The public preview does not deploy from Git. From a clean checkout of `main`, after the checks pass:

```sh
railway up --ci
```

Configuration the service reads:

- `SHIELDED_LABS_PREVIEW=1`, set by the start scripts, enables the data routes.
- `NEXT_PUBLIC_SHIELDED_LABS_FEEDBACK_PREVIEW` turns on feedback mode (see the README).
- `ZIPS_DATA_URL` makes the portal read the synced `zips-data` branch instead of the bundled ZIP snapshot. While this repository is private, `ZIPS_DATA_TOKEN` must hold a fine-grained token with read-only Contents access to it; once the repository is public, the token is not needed.
