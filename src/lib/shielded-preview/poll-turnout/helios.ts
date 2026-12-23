import { z } from 'zod';
import type { AnnouncedBallot } from '../governance-polls';
import { inPollOrder } from './panel-choices';

/** Panels that vote on Helios: its public JSON lists who may vote and each voter's latest ballot, with its time. */

const HELIOS_ORIGIN = 'https://vote.heliosvoting.org';
const HELIOS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Helios lists at most this many voters per request. */
export const HELIOS_PAGE = 500;

export function heliosUrls(electionUuid: string) {
  if (!HELIOS_UUID.test(electionUuid)) throw new Error('not a Helios election id');
  const election = `${HELIOS_ORIGIN}/helios/elections/${electionUuid}`;
  return {
    ballots: `${election}/ballots/`,
    voters: (after?: string) => `${election}/voters/?limit=${HELIOS_PAGE}${after ? `&after=${encodeURIComponent(after)}` : ''}`,
    voterList: `${election}/voters/list`,
    election,
    result: `${election}/result`,
  };
}

/** Only zone-less cast_at uses the Helios server's local time. Election deadlines are UTC. */
const castTime = z.iso.datetime({ local: true, offset: true });
const heliosClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset' });

function heliosTime(value: string): number {
  const iso = value.trim().toUpperCase().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  if (!castTime.safeParse(iso).success) return Number.NaN;
  if (/(Z|[+-]\d{2}:\d{2})$/.test(iso)) return Date.parse(iso);

  // Resolve the offset at the actual instant. On a DST transition the first estimate
  // can use the previous offset. Prefer the earlier repeated hour and skip clock gaps.
  let guess = Date.parse(`${iso}Z`);
  for (let pass = 0; pass < 3 && Number.isFinite(guess); pass++) {
    const offset = heliosClock.formatToParts(guess).find((part) => part.type === 'timeZoneName')?.value.slice(3);
    if (!offset) break;
    const at = Date.parse(`${iso}${offset}`);
    if (guess === at) return at;
    guess = at;
  }
  return Number.NaN;
}

/** When each voter's latest ballot was cast, one time per voter; ids and hashes never leave this function. */
export function heliosBallotTimes(json: unknown): number[] {
  const ballots = z.array(z.object({ voter_uuid: z.string().min(1), cast_at: z.string().nullish() })).parse(json);
  const latest = new Map<string, number>();
  for (const ballot of ballots) {
    const at = ballot.cast_at ? heliosTime(ballot.cast_at) : Number.NaN;
    const known = latest.get(ballot.voter_uuid);
    if (known === undefined || (Number.isFinite(at) && (!Number.isFinite(known) || at > known))) latest.set(ballot.voter_uuid, at);
  }
  return [...latest.values()];
}

/** One page of the voter list, as ids only: names never leave this function. */
export const heliosVoterIds = (json: unknown) =>
  z
    .array(z.object({ uuid: z.string().min(1) }))
    .parse(json)
    .map((v) => v.uuid);

/** A public, single-choice tally in portal display order. Match the ballot wording in its own language. */
export function heliosChoiceTotals(election: string, design: unknown, result: unknown, choices: AnnouncedBallot['choices']) {
  const { questions: [question] } = z.object({
    uuid: z.literal(election),
    questions: z.tuple([z.object({
      min: z.union([z.literal(0), z.literal(1)]), max: z.literal(1),
      answers: z.array(z.string()).length(choices.length),
    })]),
  }).parse(design);
  const [counts] = z.tuple([z.array(z.number().int().nonnegative()).length(choices.length)]).parse(result);
  return { counts: inPollOrder(question.answers, counts, choices), allowsBlank: question.min === 0 };
}
