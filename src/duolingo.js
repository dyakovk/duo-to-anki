import config from './config.js';
import { fetchJson, sleep } from './http.js';

const BASE = 'https://www.duolingo.com/2017-06-30';

function lexemeUrl(userId, startIndex) {
  return (
    `${BASE}/users/${userId}` +
    `/courses/${config.learningLang}/${config.uiLang}` +
    `/learned-lexemes?sortBy=ALPHABETICAL&startIndex=${startIndex}`
  );
}

// Course data fetching and active progress detection

export async function getCourseData(userId) {
  const data = await fetchJson(`${BASE}/users/${userId}?fields=currentCourse`);
  const sections = data.currentCourse?.pathSectioned;
  if (!sections) throw new Error('Failed to fetch currentCourse.pathSectioned');

  const skillNameMap = new Map();
  for (const group of data.currentCourse.skills ?? []) {
    for (const sk of group) {
      if (sk.id && sk.name) skillNameMap.set(sk.id, sk.name);
    }
  }

  const allProgressedSkills = [];
  const unitSkillGroups = [];
  const seenSkillIds = new Set();
  let sectionNum = 0;
  let activeSection = 0;
  let activeUnit = 0;

  for (const section of sections) {
    sectionNum++;
    const completedUnits = section.completedUnits ?? 0;
    const units = section.units ?? [];
    let unitInSection = 0;

    for (let i = 0; i < units.length; i++) {
      if (i > completedUnits) break;
      unitInSection++;
      const unitProgressed = [];

      for (const level of units[i].levels ?? []) {
        if (level.type !== 'skill') continue;
        const cd = level.pathLevelClientData ?? {};
        const ids = cd.skillIds ?? (cd.skillId ? [cd.skillId] : []);

        for (const id of ids) {
          if (seenSkillIds.has(id)) continue;
          seenSkillIds.add(id);
          const entry = {
            finishedLevels: i < completedUnits ? 1 : 0,
            finishedSessions: i < completedUnits ? 1234 : (level.finishedSessions ?? 0),
            skillId: { id },
          };
          allProgressedSkills.push(entry);
          unitProgressed.push(entry);
        }
      }

      if (unitProgressed.length > 0) {
        unitSkillGroups.push({
          sectionTag: `Section_${sectionNum}`,
          unitTag: `Section_${sectionNum}::Unit_${unitInSection}`,
          progressedSkills: unitProgressed,
        });
      }
    }

    // Active progress = first section with incomplete units
    if (activeSection === 0 && completedUnits < units.length) {
      activeSection = sectionNum;
      activeUnit = completedUnits + 1;
    }
  }

  if (activeSection === 0) {
    activeSection = sectionNum;
    activeUnit = (sections.at(-1)?.units ?? []).length;
  }

  return {
    progressedSkills: allProgressedSkills,
    unitSkillGroups,
    skillNameMap,
    lastSection: activeSection,
    lastUnit: activeUnit,
  };
}

// Fetch all learned words with pagination

export async function fetchLearnedLexemes(userId, progressedSkills) {
  const all = [];
  let startIndex = 0;

  while (true) {
    const data = await fetchJson(lexemeUrl(userId, startIndex), {
      method: 'POST',
      body: JSON.stringify({ lastTotalLexemeCount: 0, progressedSkills }),
    });

    all.push(...(data.learnedLexemes ?? []));
    const p = data.pagination;
    if (!p || all.length >= p.totalLexemes) break;
    startIndex = p.nextStartIndex;
  }

  return all;
}

// Build word -> tags mapping (per-unit queries)

export async function buildWordTagMap(userId, unitSkillGroups) {
  const wordSectionMap = new Map();
  const wordUnitMap = new Map();
  const total = unitSkillGroups.length;

  console.log(`  Resolving tags for ${total} units...`);

  for (let i = 0; i < total; i += 3) {
    const batch = unitSkillGroups.slice(i, i + 3);
    await Promise.all(
      batch.map(async (group) => {
        try {
          const lexemes = await fetchAllUnitLexemes(userId, group.progressedSkills);
          for (const lex of lexemes) {
            const word = lex.text ?? lex.word ?? '';
            if (!wordSectionMap.has(word)) wordSectionMap.set(word, new Set());
            wordSectionMap.get(word).add(group.sectionTag);
            if (!wordUnitMap.has(word)) wordUnitMap.set(word, new Set());
            wordUnitMap.get(word).add(group.unitTag);
          }
        } catch { /* skip individual unit errors */ }
      }),
    );
    process.stdout.write(`\r  ${Math.min(i + 3, total)}/${total}`);
    if (i + 3 < total) await sleep(200);
  }
  console.log();

  return { wordSectionMap, wordUnitMap };
}

async function fetchAllUnitLexemes(userId, progressedSkills) {
  let lexemes = [];
  let startIndex = 0;

  while (true) {
    const data = await fetchJson(lexemeUrl(userId, startIndex), {
      method: 'POST',
      body: JSON.stringify({ lastTotalLexemeCount: 0, progressedSkills }),
    });
    lexemes.push(...(data.learnedLexemes ?? []));
    const p = data.pagination;
    if (!p || lexemes.length >= p.totalLexemes) break;
    startIndex = p.nextStartIndex;
  }

  return lexemes;
}
