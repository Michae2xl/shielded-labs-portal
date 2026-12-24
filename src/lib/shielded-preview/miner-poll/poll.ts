// The Foundation's live tally and ballot builder now serve Sapling. Keep the pilot pinned.
export const minerPoll = {
  start: 3_591_200,
  end: 3_629_650,
  confirmations: 100,
  tally: 'https://upbqdn.github.io/miner-poll/tally/nu7-1.html',
  definition: 'https://hackmd.io/@upbqdn/nu7-1-miner-poll',
  announcement: 'https://forum.zcashcommunity.com/t/miner-sentiment-poll-pilot-nu7-1/59465',
  builder: 'https://github.com/upbqdn/miner-poll/blob/f3f286cb62de439348a8394db1e59949cc569f53/index.html',
  command: 'miner-poll tally --election nu7-1 --options 3,3,3,3,3 --network mainnet --start 3591200 --end 3629650 --addr 127.0.0.1:8232',
} as const;

export const saplingMinerPoll = {
  start: 3_722_500,
  end: 3_753_600,
  confirmations: 100,
  tally: 'https://miner-poll.zfnd.org/',
  definition: 'https://github.com/upbqdn/miner-poll/blob/main/sapling-pause.md',
  announcement: 'https://forum.zcashcommunity.com/t/miner-sentiment-poll-pausing-sapling-withdrawals/60513',
  builder: 'https://upbqdn.github.io/miner-poll/',
  command: 'miner-poll tally --election sapling-pause --options 3 --network mainnet --start 3722500 --end 3753600',
} as const;

export const eligibleBlocks = minerPoll.end - minerPoll.start + 1;
export interface MinerQuestion {
  id: number;
  support: number;
  oppose: number;
  abstain: number;
}

export interface MinerReading {
  updatedAt: string;
  height: number;
  tallied: number;
  withBallot: number;
  phase: 'upcoming' | 'counting' | 'confirming' | 'final';
  questions: MinerQuestion[] | null;
}

export const saplingBlocks = saplingMinerPoll.end - saplingMinerPoll.start + 1;
export interface SaplingMinerReading extends Pick<MinerReading, 'updatedAt' | 'tallied' | 'withBallot' | 'phase'> {
  /** Last block counted, not the network tip. Absent before the first eligible block. */
  height: number | null;
  /** January pause, risk-triggered pause, defer policy. */
  counts: [number, number, number] | null;
}
