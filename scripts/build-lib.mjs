// Builds the npm library + CLI bundles into lib/ (ESM).
//   lib/core/index.js   — core engine (browser-safe, bundled postcss + selector parser)
//   lib/cli/index.js    — CLI, run via `npx --yes github:lovesm0631-glitch/cssxray` (playwright-core + pngjs stay external)
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LIB = path.join(ROOT, 'lib');

export async function buildLib() {
  fs.mkdirSync(path.join(LIB, 'core'), { recursive: true });
  fs.mkdirSync(path.join(LIB, 'cli'), { recursive: true });

  await build({
    entryPoints: [path.join(ROOT, 'src/core/index.ts')],
    outfile: path.join(LIB, 'core/index.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2020'],
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
  });

  await build({
    entryPoints: [path.join(ROOT, 'src/cli/index.ts')],
    outfile: path.join(LIB, 'cli/index.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    // playwright-core and pngjs are runtime dependencies; everything else (postcss, diff) is bundled.
    external: ['playwright-core', 'pngjs'],
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
    // postcss is CommonJS and calls require('path')/require('fs'); give the ESM bundle a real require.
    banner: {
      js: "import { createRequire as __cxCreateRequire } from 'node:module'; const require = __cxCreateRequire(import.meta.url);",
    },
  });

  // Executable shebang for npm bin.
  const cliPath = path.join(LIB, 'cli/index.js');
  let cli = fs.readFileSync(cliPath, 'utf8');
  if (!cli.startsWith('#!')) cli = '#!/usr/bin/env node\n' + cli;
  fs.writeFileSync(cliPath, cli);
  fs.chmodSync(cliPath, 0o755);

  const coreSize = fs.statSync(path.join(LIB, 'core/index.js')).size;
  const cliSize = fs.statSync(cliPath).size;
  console.log(`lib built: core ${(coreSize / 1024).toFixed(0)}KB · cli ${(cliSize / 1024).toFixed(0)}KB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  buildLib().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
