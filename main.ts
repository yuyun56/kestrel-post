// main.ts — hand-in program for Kestrel Post: Island Ring Run.
// Copies game/ and screenshots/ from beside this file into the output
// directory, then writes dossier.json with the kit's buildDossier.
// Purely deterministic: no timestamps, no randomness, no network.

import { cpSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const here = import.meta.dirname;
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const screenshotsDir = join(here, 'screenshots');
if (!existsSync(screenshotsDir) || readdirSync(screenshotsDir).length === 0) {
  throw new Error('screenshots/ is missing or empty — refusing to hand in an entry with no screenshots.');
}

cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(screenshotsDir, join(outputDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outputDir, 'dossier.json'), dossier);

// Output verification pass: a corrupt or partial hand-in must fail loudly
// here, not at the grader. Walk the copied game/ tree, counting files and
// total bytes, and confirm the two load-bearing outputs are present.
const outputGameDir = join(outputDir, 'game');
let gameFileCount = 0;
let gameTotalBytes = 0;
const walkGameTree = (dir: string): void => {
  // Sort entries so traversal order (and any error naming the first
  // problem) is deterministic across runs and filesystems.
  for (const entry of readdirSync(dir).sort()) {
    const entryPath = join(dir, entry);
    const stats = statSync(entryPath);
    if (stats.isDirectory()) {
      walkGameTree(entryPath);
    } else if (stats.isFile()) {
      gameFileCount += 1;
      gameTotalBytes += stats.size;
    } else {
      throw new Error(
        `Output verification failed: unexpected non-file entry in output game/ tree: ${relative(outputGameDir, entryPath)}`,
      );
    }
  }
};
if (!existsSync(outputGameDir)) {
  throw new Error('Output verification failed: game/ is missing from the output directory.');
}
walkGameTree(outputGameDir);
if (gameFileCount === 0) {
  throw new Error('Output verification failed: output game/ tree contains no files.');
}
if (gameTotalBytes === 0) {
  throw new Error('Output verification failed: output game/ tree totals 0 bytes.');
}
if (!existsSync(join(outputGameDir, 'index.html'))) {
  throw new Error('Output verification failed: game/index.html is missing from the output.');
}
if (!existsSync(join(outputDir, 'dossier.json'))) {
  throw new Error('Output verification failed: dossier.json is missing from the output.');
}
