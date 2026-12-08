// GOLDEN BOOT DERBY — hand-in program (Node 22, standard library only).
//
// The playable game is the static site in game/ beside this file. This
// program hands it in: it copies game/ and screenshots/ into the output
// directory and writes dossier.json there using buildDossier from the
// vendored make.fun library, so the grader rebuilds the same dossier
// from the same files.
//
// In the grader the output directory is /output. Anywhere else, point
// MAKEFUN_OUTPUT_DIR at a folder to stand in for it:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Caps the scorer enforces. buildDossier refuses anything over them, so
// they are stated here in full rather than discovered at grading time.
const CAPS: DossierCaps = {
  text_max_bytes: 163840, // 160 KiB of source text for the judge
  screenshots: { max: 4, max_bytes: 262144 }, // at most 4 shots, 256 KiB each
  game_max_files: 993,
  game_max_bytes: 50331648, // 48 MiB of game files
  game_path_max_bytes: 1000,
};

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoDir, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoDir, 'screenshots'))) {
  cpSync(join(repoDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first thing it refuses. Add the measured
  // sizes a local run can fix, then fail so nothing half-built ships.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(measuredSizes(outDir));
  process.exitCode = 1;
}

/** The entry's vital signs: game file count and bytes, each screenshot's bytes. */
function measuredSizes(dir: string): string {
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  let files = 0;
  let bytes = 0;
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        files += 1;
        bytes += lstatSync(full).size;
      }
    }
  };
  if (existsSync(gameDir)) {
    walk(gameDir);
    lines.push(`  game/: ${files} files, ${bytes} bytes (caps: ${CAPS.game_max_files} files, ${CAPS.game_max_bytes} bytes)`);
  } else {
    lines.push('  game/: missing');
  }
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    lines.push(`  screenshots/: ${shots.length} files (cap: ${CAPS.screenshots.max})`);
    for (const name of shots) {
      lines.push(`    ${name}: ${lstatSync(join(shotsDir, name)).size} bytes (cap: ${CAPS.screenshots.max_bytes})`);
    }
  } else {
    lines.push('  screenshots/: missing');
  }
  return lines.join('\n');
}
