import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const BANNED_IDENTIFIERS = [
  'STOP_WORDS',
  'STOPWORDS',
  'COMMON_STOP',
  'HEADING_STOP_WORDS',
  'HINT_STOP_WORDS',
  'tokenizeContentWords',
  'scoreLineDeterministic',
  'pickBestSpanForLine',
  'tokenOverlap',
  'overlapRatio',
  'jaccardSimilarity',
  'minOverlap',
  'minOverlapRatio',
  'NEGATION_PATTERN',
  'NEGATION_RE',
  'CONCRETE_ENTITY_PATTERNS',
  'FILLER_WORDS',
  'CARDINAL_WORDS',
  'UNIT_WORDS',
  'NUMBER_WORDS_ONES',
  'NUMBER_WORDS_TENS',
  'buildTemplateLie',
  'buildExtractiveNotes',
  'buildSmartHint',
  'stemBlurWord',
  'naiveProb',
  'extractMeaningfulTerms',
  'levenshtein',
];

const ALLOW_FILE_EXCEPTIONS = new Map([
  ['levenshtein', ['server/src/core/mishearing.ts']],
]);

const ROOTS = ['server/src', 'web/src', 'packages'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.jsx']);

function walk(dir, out = []) {
  try {
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === 'dist' || entry === 'android') continue;
      const full = path.join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full, out);
      else if (EXTS.has(path.extname(entry))) out.push(full);
    }
  } catch {
    // ignore missing root
  }
  return out;
}

const rootDir = process.cwd();
const violations = [];

for (const relRoot of ROOTS) {
  const files = walk(path.join(rootDir, relRoot));
  for (const file of files) {
    const rel = path.relative(rootDir, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');
    for (const ident of BANNED_IDENTIFIERS) {
      const re = new RegExp(`\\b${ident}\\b`);
      if (re.test(content)) {
        const allowed = ALLOW_FILE_EXCEPTIONS.get(ident) ?? [];
        if (!allowed.includes(rel)) {
          violations.push(`${rel}: banned identifier '${ident}'`);
        }
      }
    }
  }
}

if (violations.length > 0) {
  console.error('Lexical gate failed:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}
console.log('Lexical gate clean (0 violations).');
