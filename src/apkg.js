import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import config from './config.js';
import { audioFileName } from './audio.js';
import { createZip } from './zip.js';

function buildModel(modelId, deckId, now) {
  return {
    id: modelId, name: config.deckName, type: 0, mod: now, usn: -1,
    sortf: 0, did: deckId,
    tmpls: [{
      name: 'Card 1', ord: 0,
      qfmt: '<div class="word">{{Word}}</div>',
      afmt:
        '{{FrontSide}}<hr id=answer>' +
        '<div class="reading">{{Reading}}</div>' +
        '<div class="translation">{{Translation}}</div>' +
        '{{#DetailedMeaning}}<div class="detailed">{{DetailedMeaning}}</div>{{/DetailedMeaning}}' +
        '{{#Audio}}<div class="audio">{{Audio}}</div>{{/Audio}}',
      bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0,
    }],
    flds: [
      { name: 'Word', ord: 0, sticky: false, rtl: false, font: 'Noto Sans JP', size: 40, media: [] },
      { name: 'Reading', ord: 1, sticky: false, rtl: false, font: 'Noto Sans JP', size: 20, media: [] },
      { name: 'Translation', ord: 2, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] },
      { name: 'DetailedMeaning', ord: 3, sticky: false, rtl: false, font: 'Arial', size: 16, media: [] },
      { name: 'Audio', ord: 4, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] },
    ],
    css:
      '.card { font-family: "Noto Sans JP", "Hiragino Sans", sans-serif; text-align: center; }' +
      ' .word { font-size: 40px; margin: 20px; }' +
      ' .reading { font-size: 24px; color: #666; }' +
      ' .translation { font-size: 22px; margin: 10px; }' +
      ' .detailed { font-size: 16px; color: #888; margin-top: 8px; }' +
      ' .audio { margin-top: 10px; }',
    latexPre: '', latexPost: '', latexsvg: false,
    req: [[0, 'any', [0]]], tags: [], vers: [],
  };
}

function buildDeck(deckId, now) {
  return {
    id: deckId, name: config.deckName, mod: now, usn: -1,
    lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0],
    collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1,
    extendNew: 0, extendRev: 0,
  };
}

const DCONF = Object.freeze({
  1: {
    id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60,
    autoplay: true, timer: 0, replayq: true,
    new: { delays: [1, 10], ints: [1, 4, 0], initialFactor: 2500, order: 1, perDay: 20 },
    rev: { perDay: 200, ease4: 1.3, ivlFct: 1, maxIvl: 36500, fuzz: 0.05 },
    lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 0 },
  },
});

const SCHEMA = `
  CREATE TABLE col (id integer PRIMARY KEY, crt integer NOT NULL, mod integer NOT NULL, scm integer NOT NULL, ver integer NOT NULL, dty integer NOT NULL, usn integer NOT NULL, ls integer NOT NULL, conf text NOT NULL, models text NOT NULL, decks text NOT NULL, dconf text NOT NULL, tags text NOT NULL);
  CREATE TABLE notes (id integer PRIMARY KEY, guid text NOT NULL, mid integer NOT NULL, mod integer NOT NULL, usn integer NOT NULL, tags text NOT NULL, flds text NOT NULL, sfld text NOT NULL, csum integer NOT NULL, flags integer NOT NULL, data text NOT NULL);
  CREATE TABLE cards (id integer PRIMARY KEY, nid integer NOT NULL, did integer NOT NULL, ord integer NOT NULL, mod integer NOT NULL, usn integer NOT NULL, type integer NOT NULL, queue integer NOT NULL, due integer NOT NULL, ivl integer NOT NULL, factor integer NOT NULL, reps integer NOT NULL, lapses integer NOT NULL, left integer NOT NULL, odue integer NOT NULL, odid integer NOT NULL, flags integer NOT NULL, data text NOT NULL);
  CREATE TABLE revlog (id integer PRIMARY KEY, cid integer NOT NULL, usn integer NOT NULL, ease integer NOT NULL, ivl integer NOT NULL, lastIvl integer NOT NULL, factor integer NOT NULL, time integer NOT NULL, type integer NOT NULL);
  CREATE TABLE graves (usn integer NOT NULL, oid integer NOT NULL, type integer NOT NULL);
`;

export function generateApkg(lexemes, audioDir) {
  const modelId = 1_700_000_000_000;
  const deckId = 1_700_000_000_001;
  const now = Math.floor(Date.now() / 1000);

  const dbPath = path.join(audioDir, '..', '_collection.anki21');
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  const db = new DatabaseSync(dbPath, { defensive: false });
  db.exec(SCHEMA);

  const colConf = JSON.stringify({
    activeDecks: [deckId], curDeck: deckId, newSpread: 0, collapseTime: 1200,
    timeLim: 0, estTimes: true, dueCounts: true, curModel: modelId,
    nextPos: 1, sortType: 'noteFld', sortBackwards: false, addToCur: true,
  });

  db.prepare('INSERT INTO col VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    1, now, now * 1000, now * 1000, 11, 0, -1, 0, colConf,
    JSON.stringify({ [modelId]: buildModel(modelId, deckId, now) }),
    JSON.stringify({ [deckId]: buildDeck(deckId, now) }),
    JSON.stringify(DCONF), '{}',
  );

  const insertNote = db.prepare('INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const insertCard = db.prepare('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');

  const mediaFiles = [];

  for (let i = 0; i < lexemes.length; i++) {
    const lex = lexemes[i];
    const word = lex.text ?? lex.word ?? '';
    const reading = lex.reading ?? '';
    const translation = lex.translations ? lex.translations.join(', ') : (lex.translation ?? '');
    const detailed = lex.detailedMeaning ?? '';
    const audioRef = lex.audioURL ? `[sound:${audioFileName(word)}]` : '';
    const tags = [lex.sectionTags, lex.unitTags].filter(Boolean).join(' ');

    const flds = [word, reading, translation, detailed, audioRef].join('\x1f');
    const csum = parseInt(crypto.createHash('sha1').update(word).digest('hex').slice(0, 8), 16);
    const guid = crypto.randomBytes(8).toString('base64url').slice(0, 10);
    const noteId = now * 1000 + i;

    insertNote.run(noteId, guid, modelId, now, -1, tags, flds, word, csum, 0, '');
    insertCard.run(noteId + 1_000_000, noteId, deckId, 0, now, -1, 0, 0, i, 0, 0, 0, 0, 0, 0, 0, 0, '');

    if (lex.audioURL) {
      const fname = audioFileName(word);
      const fp = path.join(audioDir, fname);
      if (fs.existsSync(fp)) {
        mediaFiles.push({ idx: mediaFiles.length, name: fname, filePath: fp });
      }
    }
  }

  db.close();
  const dbData = fs.readFileSync(dbPath);

  const zipFiles = [{ name: 'collection.anki21', data: dbData }];
  const mediaJson = {};
  for (const mf of mediaFiles) {
    mediaJson[String(mf.idx)] = mf.name;
    zipFiles.push({ name: String(mf.idx), data: fs.readFileSync(mf.filePath) });
  }
  zipFiles.push({ name: 'media', data: Buffer.from(JSON.stringify(mediaJson)) });

  fs.unlinkSync(dbPath);
  return createZip(zipFiles);
}
