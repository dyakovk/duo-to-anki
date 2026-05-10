import fs from 'node:fs';
import path from 'node:path';
import config, { userId } from './src/config.js';
import { getCourseData, fetchLearnedLexemes, buildWordTagMap } from './src/duolingo.js';
import { enrichLexemes } from './src/kanjiapi.js';
import { downloadAudio } from './src/audio.js';
import { generateApkg } from './src/apkg.js';

// Pipeline stages
// Each stage receives a shared context object and enriches it
// Stages run sequentially - output of one feeds into the next

async function fetchCourse(ctx) {
  const course = await getCourseData(ctx.userId);
  Object.assign(ctx, course);
  console.log(`  Skills: ${ctx.progressedSkills.length}, units: ${ctx.unitSkillGroups.length}`);
  console.log(`  Active progress: Section ${ctx.lastSection}, Unit ${ctx.lastUnit}`);
}

async function fetchWords(ctx) {
  ctx.lexemes = await fetchLearnedLexemes(ctx.userId, ctx.progressedSkills);
  console.log(`  Words fetched: ${ctx.lexemes.length}`);
  if (ctx.lexemes.length === 0) throw new Error('Word list is empty.');
}

async function resolveTags(ctx) {
  const { wordSectionMap, wordUnitMap } = await buildWordTagMap(ctx.userId, ctx.unitSkillGroups);
  for (const lex of ctx.lexemes) {
    const word = lex.text ?? lex.word ?? '';
    lex.sectionTags = [...(wordSectionMap.get(word) ?? [])].join(' ');
    lex.unitTags = [...(wordUnitMap.get(word) ?? [])].join(' ');
  }
}

async function enrichReadings(ctx) {
  await enrichLexemes(ctx.lexemes);
}

async function downloadAudioStage(ctx) {
  ctx.audioDir = path.join(config.outputDir, '_audio');
  await downloadAudio(ctx.lexemes, ctx.audioDir);
}

async function buildApkg(ctx) {
  const apkgBuf = generateApkg(ctx.lexemes, ctx.audioDir);
  ctx.apkgName = `duolingo_s${ctx.lastSection}_u${ctx.lastUnit}.apkg`;

  if (!fs.existsSync(config.outputDir)) fs.mkdirSync(config.outputDir, { recursive: true });
  fs.writeFileSync(path.join(config.outputDir, ctx.apkgName), apkgBuf);
}

async function cleanup(ctx) {
  fs.rmSync(ctx.audioDir, { recursive: true, force: true });

  const r = ctx.lexemes.filter((l) => l.reading).length;
  const m = ctx.lexemes.filter((l) => l.detailedMeaning).length;
  const t = ctx.lexemes.filter((l) => l.sectionTags).length;
  const a = ctx.lexemes.filter((l) => l.audioURL).length;
  console.log(`  Words: ${ctx.lexemes.length} | Audio: ${a} | Readings: ${r} | Meanings: ${m} | Tags: ${t}`);
}

// Pipeline runner

const pipeline = [
  ['Fetch course data',   fetchCourse],
  ['Fetch vocabulary',    fetchWords],
  ['Resolve tags',        resolveTags],
  ['Enrich with readings', enrichReadings],
  ['Download audio',      downloadAudioStage],
  ['Generate APKG',       buildApkg],
  ['Cleanup',             cleanup],
];

async function run() {
  const ctx = { userId };
  console.log(`User ID: ${userId}\n`);

  for (const [name, stage] of pipeline) {
    const t0 = performance.now();
    console.log(`[${name}]`);
    await stage(ctx);
    console.log(`  done in ${((performance.now() - t0) / 1000).toFixed(1)}s\n`);
  }

  console.log(`Result: ${ctx.apkgName}`);
  console.log('Import the .apkg file into Anki via File -> Import');
}

await run();
