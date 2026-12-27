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
| ZCAP turnout | Public SIV counter and a separate file for each poll on the `turnout-data` branch | Hourly GitHub workflow and a 1-minute portal cache | Last good reading or the NU7.1 archive when applicable |
| Miner sentiment | [Sapling tally](https://miner-poll.zfnd.org/) and [NU7.1 archive](https://upbqdn.github.io/miner-poll/tally/nu7-1.html) | 1-minute portal cache | Last valid reading for the same poll or unavailable |

The NSM balance is scheduled issuance minus the issued supply in all chain value pools at the tip, as ZIP 237 defines it; `src/lib/shielded-preview/nsm/balance.ts` holds the subsidy rules and the published test values. The formula holds until the reissuance height (block 8,939,664); from there the balance depends on every prior block and the portal stops computing it.

The GitHub sources run without a token. Conditional requests keep unchanged repositories out of the hourly limit; if the limit is reached, the pages show the last reading and say so.

## Coinholder share counts

The coinholder card and each question read `/shielded-vote/v1/vote-summary/{round}` from Valar Group, with the Zcash Foundation mirror as fallback, cached for one minute. This is the share-count metric displayed by Zakura. For each question, the portal sums `options[].ballot_count`; the card sums the question counts in that same response (five for NU7.1, one for Sapling). It never adds consecutive snapshots, divides by 16, or treats a share as a unique person or ZEC. The provider rejects another round, duplicate or missing questions, invalid counts and unsafe integer totals; on failure it retains the last good reading with its original timestamp.

The old `248 votes` reading on 17 November 2026 came from a different measure: `createVoteChainScanner` read successful `delegate_and_cast_vote_batch`, `cast_vote_batch` and `cast_vote` events, retained each event/transaction pair once, and counted the questions included in each cast. Q1–Q5 were 243, 243, 244, 244 and 248 at the observed reading. The headline used `Math.max`, so it showed Q5's 248, not the sum of questions or a count of people. A wallet can submit multiple note bundles. The portal now shows casts separately from accepted shares. Check the time on each reading, especially while the scanner catches up after a restart.

The share summary exposes current totals, not historical event times. The former cast-history curve and comparison with the earlier poll are therefore not shown as share history. Daily charts show the panel ballot series. Never relabel the old series as shares or fill missing share history with invented values. Final ZEC-weighted results remain separate from these participation counters.

## Helios panels

The public Helios server supplies zone-less `cast_at` values in `America/Los_Angeles`. Convert those to UTC before grouping by day. Respect explicit offsets and keep election deadlines in UTC. Count each voter’s latest ballot once.

For the Sapling poll, match the election UUID, answer order and single-choice rules to the published design. Zcash Brasil and [Zcash Español](https://vote.heliosvoting.org/helios/elections/ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce/view) require one answer. ZecHub and the Engineering Caucus accept a blank ballot. Reconcile published counts against fresh post-close participation. A blank ballot counts toward turnout. Percentages show the distribution of nonblank responses.

## Miner sentiment

The live URL changes elections. When the Foundation moves to a new poll, pin the previous tally to its archive in `src/lib/shielded-preview/miner-poll/poll.ts` and check its ballot builder link. Keep each parser tied to its own election.

The [Sapling rules](https://github.com/upbqdn/miner-poll/blob/main/sapling-pause.md) cover blocks 3,722,500 through 3,753,600 inclusive. The miner panel shows public counts during voting. The Results table waits for all 31,101 blocks, matching ballot and answer totals, and the Foundation’s final status after 100 confirmations. Percentages use all tallied blocks, including those without a ballot.

## Hourly ZCAP turnout

`.github/workflows/zcap-sync.yml` requests a run at minute 47 each hour. GitHub may delay or skip runs. Each job reads the public SIV `num_votes` counter for its own election. Pending and invalidated votes are separate. If the API fails, the collector tries the public status page in Chrome. Both reads can fail without overwriting the history.

| Poll | SIV election | File at the root of `turnout-data` | Close in UTC |
| --- | --- | --- | --- |
| NU7.1 | [1794682180496](https://siv.org/election/1794682180496) | `zcap.json` | 1 Dec 2026, 02:59 |
| Sapling pause | [1798020598765](https://siv.org/election/1798020598765) | `zcap-sapling-pause.json` | 5 Jan 2027, 23:59 |

The workflow on `main` saves cumulative observations by time and method. Retries can replace an automated sample in the same UTC hour. Preserve earlier observations and leave missed hours empty. Each job independently stops collecting once it has saved an automated reading at or after its own close. Keep the shared workflow enabled while any poll needs readings.

To confirm automatic collection, find a run with event `schedule`, inspect the relevant publication step, and compare the saved timestamp and total with the series in the portal API. A manual rerun retains the original event and does not establish recurrence. The Sapling portal also reads SIV directly, so its latest point can be newer than the saved file. Its public membership list is only a reference for the percentage.

The portal can read public histories without credentials. Private histories require a server-only token with read access to repository contents (`ZCAP_DATA_TOKEN` or the existing `ZIPS_DATA_TOKEN`). The optional `ZCAP_DATA_URL` override applies to NU7.1. Test the collector with `node --test scripts/zcap/sync.test.mjs` on Node 24+ and the portal with `npm test`.

## What needs a person

| Content | Where | How |
| --- | --- | --- |
| Blog posts and official pages | `editorial/catalog.json`, `editorial/documents.json` | `python3 scripts/shielded-preview/import-editorial.py`, or `--only <id>` to refresh one document and leave the rest |
| Articles published away from shieldedlabs.net | `editorial/linked-articles.ts` | Add an entry with a short summary and links. For the full text, paste it into `editorial/article-text/<id>.md` and run `npm run import:article-text`. The imported post replaces the entry once the site publishes an article with the same title |
| Team | `team-profiles.ts`, `TEAM_REVIEWED` in `content.ts` | Only what each person's own records show |
| Milestones | `milestones` and `MILESTONES_REVIEWED` in `content.ts` | Each entry cites its primary source; a network upgrade also points at its governance record |
| Crosslink milestones and target window | `crosslink/roadmap.json` | The one place that holds them: the Milestones page, the project page and the shared data all read it |
| What Crosslink is, on its project page | `crosslink/what-it-is.ts` | Three short parts in the portal's words. Its test holds the FAQ sentences each part sums up; when an import changes one, the test fails: read the new answer and revise that part |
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
