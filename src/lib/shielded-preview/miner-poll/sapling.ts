import { parse, type HTMLElement } from 'node-html-parser';
import { POLLS } from '../governance-polls';
import { inPollOrder } from '../poll-turnout/panel-choices';
import { saplingBlocks, saplingMinerPoll, type SaplingMinerReading } from './poll';

const { start, end, confirmations, command } = saplingMinerPoll;
const fmt = (value: number) => value.toLocaleString('en-US');
const text = (element: HTMLElement) => element.text.trim().replace(/\s+/g, ' ');

function only(parent: HTMLElement, selector: string) {
  const elements = parent.querySelectorAll(selector);
  if (elements.length !== 1) throw new Error('Missing or ambiguous Sapling tally field');
  return elements[0];
}

function integer(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) throw new Error('Invalid Sapling block count');
  const count = Number(value.replaceAll(',', ''));
  if (!Number.isSafeInteger(count)) throw new Error('Invalid Sapling block count');
  return count;
}

// Compare in tenths of a percent, allowing either rounding direction at an exact tie.
function checkShare(percentage: string | undefined, count: number, total: number) {
  if (!percentage || Math.abs(Number(percentage.replace('.', '')) * total - 1000 * count) > total / 2) {
    throw new Error('Inconsistent Sapling miner percentage');
  }
}

function readCounts(main: HTMLElement, tallied: number, withBallot: number): [number, number, number] {
  const section = only(main, 'section');
  const legend = only(main, '.legend');
  if (legend.parentNode !== section || text(only(section, 'h3')) !==
      'Do you support temporarily disabling withdrawals in the Sapling pool on January 12th, 2027, until the quantum recovery circuits are live?') {
    throw new Error('Unexpected Sapling miner question');
  }

  const answers: string[] = [];
  const votes: number[] = [];
  let unanswered: number | undefined;
  for (const row of legend.children) {
    // The Foundation prints the rounded percentage first, then the actual count in <small>.
    const match = /^(.+) (\d{1,3}\.\d)% ([\d,]+)$/.exec(text(row));
    if (!match || text(only(row, 'small')) !== match[3]) throw new Error('Invalid Sapling miner result');
    const count = integer(match[3]);
    checkShare(match[2], count, tallied);
    if (match[1] === 'No answer') {
      if (unanswered !== undefined) throw new Error('Duplicate Sapling no-answer count');
      unanswered = count;
    } else {
      answers.push(match[1]);
      votes.push(count);
    }
  }
  if (!answers.includes('Support: Schedule the pause for January 12th.')) throw new Error('Unexpected Sapling pause date');
  const [scheduled, risk, defer] = inPollOrder(answers, votes, POLLS['sapling-pause'].ballot.choices);
  if (scheduled + risk + defer !== withBallot || unanswered !== tallied - withBallot) {
    throw new Error('Inconsistent Sapling miner results');
  }
  return [scheduled, risk, defer];
}

export function parseSaplingMinerTally(html: string): SaplingMinerReading {
  // Parse the <code> inside <pre> so we can check the election and exact voting range.
  const main = only(parse(html, { blockTextElements: { script: true, noscript: true, style: true } }), 'main');
  const footer = only(main, 'footer');
  if (main.querySelector('.demo') || text(only(main, 'h1')) !== 'Miner poll on pausing Sapling withdrawals'
      || !text(main).includes(`Each Mainnet block from ${fmt(start)} to ${fmt(end)} counts once.`)
      || text(only(footer, 'pre code')) !== command) {
    throw new Error('Expected the official Sapling miner tally');
  }

  const tiles = only(main, '.tiles').children;
  const tile = (label: string) => {
    const item = tiles.find(el => text(only(el, 'h3')) === label);
    if (!item || tiles.length !== 3) throw new Error('Missing or ambiguous Sapling miner total');
    return only(item, '.big');
  };
  const statusTile = tile('Status');
  const status = text(statusTile);
  const note = statusTile.nextElementSibling?.text.trim();
  const blocks = tile('Blocks tallied');
  const tallied = integer(text(blocks));
  const ballots = tile('Blocks with a ballot');
  const withBallot = integer(text(ballots));
  const progress = /^of ([\d,]+) \((\d{1,3}\.\d)%\)$/.exec(blocks.nextElementSibling?.text.trim() ?? '');
  const stamp = /^Updated (\d{4}-\d\d-\d\d) (\d\d:\d\d) UTC(?:, through Mainnet block ([\d,]+))?\./.exec(text(footer));
  if (!stamp || !progress || integer(progress[1]) !== saplingBlocks
      || withBallot > tallied || tallied > saplingBlocks) {
    throw new Error('Incomplete or inconsistent Sapling miner tally');
  }
  checkShare(progress[2], tallied, saplingBlocks);
  if (tallied) {
    const share = /^(\d{1,3}\.\d)% of the blocks tallied$/.exec(ballots.nextElementSibling?.text.trim() ?? '');
    checkShare(share?.[1], withBallot, tallied);
  }
  const updatedAt = `${stamp[1]}T${stamp[2]}:00.000Z`;
  if (new Date(updatedAt).toISOString() !== updatedAt) throw new Error('Invalid Sapling miner timestamp');

  if (status === 'Not started') {
    if (tallied || stamp[3] || main.querySelector('section, .legend') || note !== `Voting opens at block ${fmt(start)}.`) {
      throw new Error('Unexpected Sapling miner results before opening');
    }
    return { updatedAt, height: null, tallied, withBallot, phase: 'upcoming', counts: null };
  }

  // The footer reports the last block tallied, not the chain tip. It stays at end during confirmation.
  const height = integer(stamp[3] ?? '');
  if (!tallied || height !== start + tallied - 1) throw new Error('Inconsistent Sapling miner height');
  let phase: SaplingMinerReading['phase'];
  if (status === 'Open' && height < end && note === `Voting closes at block ${fmt(end)}.`) {
    phase = 'counting';
  } else if (status === 'Awaiting confirmations' && height === end
      && note === `The tally is final once block ${fmt(end)} has ${confirmations} confirmations.`) {
    phase = 'confirming';
  } else if (status === 'Final' && height === end
      && note?.startsWith(`Block ${fmt(end)} has ${confirmations} confirmations.`)
      && /^[a-f0-9]{64}$/i.test(text(only(statusTile.parentNode, 'code')))) {
    phase = 'final';
  } else {
    throw new Error('Inconsistent Sapling miner status');
  }
  return { updatedAt, height, tallied, withBallot, phase, counts: readCounts(main, tallied, withBallot) };
}
