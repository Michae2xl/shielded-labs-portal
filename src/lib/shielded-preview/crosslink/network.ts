import { z } from 'zod';

/** The explorer whose public read API reports the feature net; it reads its own zebra-crosslink node. */
export const SCAN = 'https://crosslinkscan.org';
export const SCAN_STATUS = `${SCAN}/api/v1/status`;

export type NetworkReading = {
  network: string; ticker: string; tipHeight: number; finalHeight: number; finalityGap: number;
  crosslinkActive: boolean; activeFinalizers: number; candidateFinalizers: number;
  /** When the explorer last updated its own reading. */
  updatedAt: string;
};
export type NetworkSource = { state: 'fetched' | 'stale' | 'unavailable'; observedAt: string | null; reading: NetworkReading | null; source: string };

const height = z.number().int().nonnegative();
const statusSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    network: z.string().min(1).max(80), ticker: z.string().min(1).max(12),
    tipHeight: height, finalHeight: height, finalityGap: height, crosslinkActive: z.boolean(),
    finalizers: z.object({ candidates: height, active: height }),
    updatedAt: z.number().int().positive(),
  }),
});

/** The explorer's answer as a reading; anything that does not fit, or does not add up, is refused. */
export function parseNetworkStatus(raw: unknown): NetworkReading {
  const { data } = statusSchema.parse(raw);
  if (data.finalHeight > data.tipHeight || data.tipHeight - data.finalHeight !== data.finalityGap) throw new Error('Heights do not match the finality gap');
  if (data.finalizers.active > data.finalizers.candidates) throw new Error('More active finalizers than candidates');
  return {
    network: data.network, ticker: data.ticker, tipHeight: data.tipHeight, finalHeight: data.finalHeight, finalityGap: data.finalityGap,
    crosslinkActive: data.crosslinkActive, activeFinalizers: data.finalizers.active, candidateFinalizers: data.finalizers.candidates,
    updatedAt: new Date(data.updatedAt).toISOString(),
  };
}
