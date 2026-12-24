import 'server-only';
import { minerPoll, saplingMinerPoll } from './poll';
import { parseMinerTally } from './parse';
import { parseSaplingMinerTally } from './sapling';

// The live site changes elections. Only the matching parser can accept a page.
async function readMinerPage<T>(fetcher: typeof fetch, url: string, parse: (html: string) => T) {
  const response = await fetcher(url, {
    cache: 'no-store', signal: AbortSignal.timeout(8_000),
    headers: { Accept: 'text/html', 'User-Agent': 'Shielded-Labs-Portal' },
  });
  if (!response.ok) throw new Error('Miner tally unavailable');
  const html = await response.text();
  if (html.length > 2_000_000) throw new Error('Miner page too large');
  return parse(html);
}

export const readNu71Miners = (fetcher: typeof fetch) => readMinerPage(fetcher, minerPoll.tally, parseMinerTally);
export const readSaplingMiners = (fetcher: typeof fetch) => readMinerPage(fetcher, saplingMinerPoll.tally, parseSaplingMinerTally);
