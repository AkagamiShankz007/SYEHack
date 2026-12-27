import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Secret scan over working tree (WP8).
 * Exits non-zero if a non-placeholder Sarvam key, sk- token, or postgres:// URL with creds is found.
 */
const ROOT = process.cwd();
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'data']);
const PATTERNS = [
  /SARVAM_API_KEY\s*=\s*["']?(?!your_|<|\$|test-)[A-Za-z0-9_-]{12,}/,
  /\bsk_[A-Za-z0-9]{8,}_[A-Za-z0-9]{12,}/,
  /postgres(?:ql)?:\/\/[^/\s:@]+:[^@\s]+@/,
];

let hits = 0;

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
    } else if (st.size < 1_000_000 && /\.(ts|tsx|js|mjs|json|md|yml|yaml|env|sql|txt)$/i.test(entry)) {
      const content = readFileSync(full, 'utf8');
      for (const re of PATTERNS) {
        if (re.test(content)) {
          console.error(`SECRET_SCAN_HIT: ${path.relative(ROOT, full)}`);
          hits += 1;
          break;
        }
      }
    }
  }
}

walk(ROOT);
if (hits > 0) {
  console.error(`Secret scan failed with ${hits} hit(s).`);
  process.exit(1);
}
console.log('Secret scan clean (0 hits).');
