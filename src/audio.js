import fs from 'node:fs';
import path from 'node:path';

import { fetchBuffer } from './http.js';

export function audioFileName(word) {
  return `duo_${word.replace(/[^\w\u3000-\u9fff\u30a0-\u30ff\u3040-\u309f]/g, '_')}.mp3`;
}

export async function downloadAudio(lexemes, audioDir) {
  if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
  const withAudio = lexemes.filter((l) => l.audioURL);
  console.log(`  Downloading audio: ${withAudio.length} files...`);

  for (let i = 0; i < withAudio.length; i += 10) {
    await Promise.all(
      withAudio.slice(i, i + 10).map(async (lex) => {
        const word = lex.text ?? lex.word ?? '';
        const fp = path.join(audioDir, audioFileName(word));
        if (fs.existsSync(fp)) return;
        try {
          const buf = await fetchBuffer(lex.audioURL);
          if (buf) fs.writeFileSync(fp, buf);
        } catch { /* skip failed downloads */ }
      }),
    );
    process.stdout.write(`\r  ${Math.min(i + 10, withAudio.length)}/${withAudio.length}`);
  }
}
