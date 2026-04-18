import dns from 'dns/promises';
import { logger } from '../config/logger';

interface MxRecord {
  priority: number;
  exchange: string;
}

const mxCache = new Map<string, { records: MxRecord[]; ts: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export const mxService = {
  async resolveMx(domain: string): Promise<MxRecord[]> {
    const cached = mxCache.get(domain);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      return cached.records;
    }

    try {
      const records = await dns.resolveMx(domain);
      const sorted = records.sort((a, b) => a.priority - b.priority);
      mxCache.set(domain, { records: sorted, ts: Date.now() });
      return sorted;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      logger.debug(`MX lookup failed for ${domain}: ${msg}`);
      return [];
    }
  },

  async hasMx(domain: string): Promise<boolean> {
    const records = await this.resolveMx(domain);
    return records.length > 0;
  },
};
