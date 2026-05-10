import config from './config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retry with exponential backoff + jitter (DDIA Ch.8 - handles unreliable networks)
async function fetchWithRetry(url, options = {}, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(30_000),
      });

      if (resp.ok) return resp;

      if ((resp.status >= 500 || resp.status === 429) && attempt < retries) {
        const delay = 1_000 * 2 ** attempt + Math.random() * 1_000;
        await sleep(delay);
        continue;
      }

      const text = await resp.text();
      throw new Error(`HTTP ${resp.status}: ${text}`);
    } catch (err) {
      if (err.message?.startsWith('HTTP')) throw err;
      if (attempt === retries) throw err;
      const delay = 1_000 * 2 ** attempt + Math.random() * 1_000;
      await sleep(delay);
    }
  }
}

const duoHeaders = {
  Authorization: `Bearer ${config.jwt}`,
  'User-Agent': config.userAgent,
  'Content-Type': 'application/json',
};

export async function fetchJson(url, options = {}) {
  const resp = await fetchWithRetry(url, { ...options, headers: { ...duoHeaders, ...options.headers } });
  return resp.json();
}

export async function fetchBuffer(url) {
  const resp = await fetchWithRetry(url, {
    headers: { 'User-Agent': config.userAgent },
  });
  return Buffer.from(await resp.arrayBuffer());
}

export { sleep };
