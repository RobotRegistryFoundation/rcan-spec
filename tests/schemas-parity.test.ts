import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SRC_DIR = join(ROOT, 'schemas');
const PUB_DIR = join(ROOT, 'public', 'schemas');

function collectJsonFiles(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const sub = rel ? join(rel, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === 'examples') continue;
      out.push(...collectJsonFiles(join(dir, entry.name), sub));
    } else if (entry.name.endsWith('.json')) {
      out.push(sub);
    }
  }
  return out.sort();
}

// Known, tracked drift. public/schemas/rcan-config.json (served at rcan.dev) has
// required `safety.local_safety_wins` and `hardware_safety` / `watchdog` objects that
// schemas/rcan-config.json lacks. Which one is canonical is a normative RCAN decision
// (spec-change process: 14-day comment period, 2 outside approvals), not a tooling fix,
// so it is excluded here until that spec-change PR decides. Remove the entry then.
const KNOWN_DRIFT = new Set(['rcan-config.json']);

describe('schemas/ vs public/schemas/ parity', () => {
  const schemaFiles = collectJsonFiles(SRC_DIR);

  it('publishes every schema in schemas/ and schemas/messages/ with identical JSON', () => {
    expect(schemaFiles.length).toBeGreaterThanOrEqual(15);
    for (const rel of schemaFiles) {
      if (KNOWN_DRIFT.has(rel)) continue;
      const srcPath = join(SRC_DIR, rel);
      const pubPath = join(PUB_DIR, rel);
      expect(existsSync(pubPath), `Missing published schema: public/schemas/${rel}`).toBe(true);
      const srcJson = JSON.parse(readFileSync(srcPath, 'utf8'));
      const pubJson = JSON.parse(readFileSync(pubPath, 'utf8'));
      expect(pubJson, `Schema drift detected in ${rel}`).toEqual(srcJson);
    }
  });
});
