import config from './config.js';

const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/;
const cache = new Map();

function firstKanji(str) {
  return str.match(KANJI_RE)?.[0] ?? null;
}

async function fetchWords(kanji) {
  const url = `https://kanjiapi.dev/v1/words/${encodeURIComponent(kanji)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': config.userAgent },
    signal: AbortSignal.timeout(15_000),
  });
  if (!resp.ok) return [];
  return resp.json();
}

function findEntry(word) {
  const kanji = firstKanji(word);
  if (!kanji) return null;
  for (const entry of cache.get(kanji) ?? []) {
    for (const v of entry.variants ?? []) {
      if (v.written === word) {
        return {
          pronounced: v.pronounced ?? '',
          glosses: entry.meanings?.flatMap((m) => m.glosses) ?? [],
        };
      }
    }
  }
  return null;
}

export async function enrichLexemes(lexemes) {
  // Collect unique kanji characters
  const kanjiSet = new Set();
  for (const lex of lexemes) {
    const k = firstKanji(lex.text ?? lex.word ?? '');
    if (k) kanjiSet.add(k);
  }

  // Preload kanji data in batches of 5
  const list = [...kanjiSet];
  console.log(`  Fetching KanjiAPI data for ${list.length} unique kanji...`);

  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(
      list.slice(i, i + 5).map(async (k) => {
        if (!cache.has(k)) {
          try { cache.set(k, await fetchWords(k)); }
          catch { cache.set(k, []); }
        }
      }),
    );
    process.stdout.write(`\r  ${Math.min(i + 5, list.length)}/${list.length}`);
  }
  console.log();

  // Enrich each word with reading and detailed meaning
  for (const lex of lexemes) {
    const word = lex.text ?? lex.word ?? '';
    if (!KANJI_RE.test(word)) continue;
    const entry = findEntry(word);
    if (!entry) continue;
    lex.reading = entry.pronounced;
    if (entry.glosses.length > 0) {
      lex.detailedMeaning = entry.glosses.join(', ');
    }
  }
}
