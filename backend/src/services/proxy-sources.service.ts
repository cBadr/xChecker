import https from 'https';
import http from 'http';

export interface ProxySource {
  id: string;
  name: string;
  url: string;
  type: 'socks5';
  description: string;
}

export const PROXY_SOURCES: ProxySource[] = [
  {
    id: 'proxyscrape',
    name: 'ProxyScrape',
    url: 'https://api.proxyscrape.com/v2/?request=getproxies&protocol=socks5&timeout=10000&country=all&ssl=all&anonymity=all',
    type: 'socks5',
    description: 'Updated every 5 minutes — large real-time list',
  },
  {
    id: 'thespeedx',
    name: 'TheSpeedX',
    url: 'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt',
    type: 'socks5',
    description: 'GitHub-maintained, updated daily',
  },
  {
    id: 'monosans',
    name: 'Monosans',
    url: 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/socks5.txt',
    type: 'socks5',
    description: 'Auto-updated hourly via CI',
  },
  {
    id: 'hookzof',
    name: 'Hookzof',
    url: 'https://raw.githubusercontent.com/hookzof/socks5_list/master/proxy.txt',
    type: 'socks5',
    description: 'Community-maintained daily list',
  },
  {
    id: 'shiftytr',
    name: 'ShiftyTR',
    url: 'https://raw.githubusercontent.com/ShiftyTR/Proxy-List/master/socks5.txt',
    type: 'socks5',
    description: 'Daily updated community list',
  },
];

function fetchText(url: string, timeout = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    const doRequest = (currentUrl: string, redirects: number) => {
      if (redirects > 5) { reject(new Error('Too many redirects')); return; }
      const lib = currentUrl.startsWith('https') ? https : http;
      const req = lib.get(currentUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProxyChecker/1.0)' },
      }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          doRequest(res.headers.location, redirects + 1);
          return;
        }
        if (res.statusCode && res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => resolve(data));
        res.on('error', reject);
      });
      req.setTimeout(timeout, () => { req.destroy(); reject(new Error('Request timeout')); });
      req.on('error', reject);
    };
    doRequest(url, 0);
  });
}

const PROXY_LINE_RE = /^(\d{1,3}\.){3}\d{1,3}:\d{2,5}$/;

export function parseProxyList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(line => line.trim().split(/\s/)[0])
    .filter(line => PROXY_LINE_RE.test(line));
}

export interface ImportSourceResult {
  sourceId: string;
  fetched: number;
  imported: number;
  duplicates: number;
  error?: string;
}

export async function autoImportFromSources(
  sourceIds: string[],
  existingKeys: Set<string>,
  onCreate: (host: string, port: number) => void,
): Promise<ImportSourceResult[]> {
  const sources = sourceIds.length > 0
    ? PROXY_SOURCES.filter(s => sourceIds.includes(s.id))
    : PROXY_SOURCES;

  return Promise.all(sources.map(async (source) => {
    try {
      const text = await fetchText(source.url);
      const lines = parseProxyList(text);
      let imported = 0;
      let duplicates = 0;

      for (const line of lines) {
        const colonIdx = line.lastIndexOf(':');
        const host = line.slice(0, colonIdx);
        const port = parseInt(line.slice(colonIdx + 1), 10);
        const key = `${host}:${port}`;
        if (existingKeys.has(key)) { duplicates++; continue; }
        existingKeys.add(key);
        onCreate(host, port);
        imported++;
      }

      return { sourceId: source.id, fetched: lines.length, imported, duplicates };
    } catch (err: any) {
      return { sourceId: source.id, fetched: 0, imported: 0, duplicates: 0, error: err.message };
    }
  }));
}
