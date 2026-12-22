// CSS X-Ray — real CLI runs against the local fixture site (Chromium via playwright-core).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI = path.join(ROOT, 'lib/cli/index.js');
const FIXTURE = path.join(ROOT, 'tests/fixtures/site');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cssxray-cli-test-'));

function baseEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  const libDirs = ['/workspace/work/debs/libs/usr/lib/x86_64-linux-gnu'];
  env.LD_LIBRARY_PATH = [env.LD_LIBRARY_PATH, ...libDirs].filter(Boolean).join(':');
  delete env.CSSXRAY_LICENSE;
  delete env.CSSXRAY_LOCAL_LICENSE_OK;
  return { ...env, ...extra };
}

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      { cwd: ROOT, env: baseEnv(env), timeout: 120000, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({ code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0, stdout: String(stdout), stderr: String(stderr) });
      }
    );
  });
}

let out1;

test('CLI: --help prints usage and exits 0', async () => {
  const r = await runCli(['--help']);
  assert.equal(r.code, 0);
  assert.ok(r.stdout.includes('Usage'));
  assert.ok(r.stdout.includes('--pixel-guard'));
});

test('CLI: invoked through a bin symlink (npx cssxray / .bin/cssxray) still runs', async () => {
  const binDir = path.join(TMP, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const link = path.join(binDir, 'cssxray');
  try { fs.unlinkSync(link); } catch {}
  fs.symlinkSync(CLI, link);
  const r = await new Promise((resolve) => {
    execFile(link, ['--help'], { cwd: ROOT, env: baseEnv(), timeout: 60000 }, (err, stdout, stderr) => {
      resolve({ code: err ? 1 : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
  assert.equal(r.code, 0);
  assert.ok(r.stdout.includes('Usage'), `expected usage text, got: ${r.stdout}${r.stderr}`);
});

test('CLI: --version prints the version', async () => {
  const r = await runCli(['--version']);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), '0.1.0');
});

test('CLI: no target exits 1 with a clear error', async () => {
  const r = await runCli([]);
  assert.equal(r.code, 1);
  assert.ok(r.stderr.includes('No target given'));
});

test('CLI: free run on a local directory produces cleaned CSS, report, safelist and JSON', async () => {
  out1 = path.join(TMP, 'out1');
  const r = await runCli([FIXTURE, '--out', out1]);
  assert.equal(r.code, 0, r.stderr);
  for (const f of ['style.cleaned.css', 'cssxray-report.html', '.cssxray.json', 'cssxray.json', 'style.diff']) {
    assert.ok(fs.existsSync(path.join(out1, f)), `missing ${f}`);
  }
  const json = JSON.parse(fs.readFileSync(path.join(out1, 'cssxray.json'), 'utf8'));
  assert.equal(json.tool, 'cssxray');
  assert.equal(json.observation.pages, 1);
  assert.deepEqual(json.observation.viewports.sort(), ['1920', '375', '768']);
  assert.ok(json.totals.unused >= 6, `unused=${json.totals.unused}`);
  assert.ok(json.observation.clicks > 0);
  assert.ok(json.observation.hovers > 0, 'CLI should perform a real hover sweep');

  const cleaned = fs.readFileSync(path.join(out1, 'style.cleaned.css'), 'utf8');
  assert.ok(!cleaned.includes('.legacy-removed'));
  assert.ok(!cleaned.includes('.old-banner'));
  assert.ok(!cleaned.includes('#old-dialog'));
  assert.ok(cleaned.includes('.site-header'));
  assert.ok(cleaned.includes('.hero-title'));
  assert.ok(cleaned.includes('.badge-ok'));
  assert.ok(cleaned.includes('.faq-q'));
  assert.ok(cleaned.includes('@keyframes unused-spin'), 'unused keyframes stay by default');
  assert.ok(cleaned.includes('@media print'), 'print rules stay');

  // One page: the second page's class is not seen → Verified unused in the single-page run.
  const second = json.sheets[0].rules.flatMap((x) => x.selectorVerdicts).find((s) => s.selector === '.second-page');
  assert.ok(second, 'second-page selector should be reported');
  assert.equal(second.verdict, 'unused');

  // Dynamic/state/at-rule items are Review, not deleted.
  const svs = json.sheets[0].rules.flatMap((x) => x.selectorVerdicts);
  assert.equal(svs.find((s) => s.selector === '.badge-info').reason, 'dynamic-pattern');
  assert.equal(svs.find((s) => s.selector === '.is-active').reason, 'dynamic-pattern');
  assert.equal(svs.find((s) => s.selector === '.menu:hover').verdict, 'review');
  assert.equal(json.sheets[0].rules.find((x) => x.kind === 'keyframes').reason, 'keyframes-opt-in');

  const report = fs.readFileSync(path.join(out1, 'cssxray-report.html'), 'utf8');
  assert.ok(report.includes('data-unused='));
  assert.ok(!/https?:\/\//.test(report));
  const draft = JSON.parse(fs.readFileSync(path.join(out1, '.cssxray.json'), 'utf8'));
  assert.ok(draft.safelist.includes('badge-*'));
});

test('CLI: --format sarif writes valid SARIF 2.1.0 with one result per unused selector', async () => {
  const out = path.join(TMP, 'out-sarif');
  const r = await runCli([FIXTURE, '--out', out, '--format', 'sarif']);
  assert.equal(r.code, 0, r.stderr);
  const sarif = JSON.parse(fs.readFileSync(path.join(out, 'cssxray.sarif'), 'utf8'));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.name, 'CSS X-Ray');
  assert.ok(sarif.runs[0].results.length >= 6);
  assert.ok(sarif.runs[0].results.every((x) => x.ruleId === 'cssxray/verified-unused' && x.locations[0].physicalLocation.artifactLocation.uri === 'style.css'));
});

test('CLI: --fail-on exits 2 when the metric exceeds the threshold and 0 when it does not', async () => {
  const bad = await runCli([FIXTURE, '--out', path.join(TMP, 'out-gate-bad'), '--fail-on', 'unused-rules:0', '--quiet']);
  assert.equal(bad.code, 2);
  const ok = await runCli([FIXTURE, '--out', path.join(TMP, 'out-gate-ok'), '--fail-on', 'unused-rules:999', '--quiet']);
  assert.equal(ok.code, 0);
});

test('CLI: --json prints a parseable JSON document to stdout', async () => {
  const r = await runCli([FIXTURE, '--out', path.join(TMP, 'out-json'), '--json']);
  assert.equal(r.code, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.tool, 'cssxray');
  assert.ok(data.totals.rulesTotal > 10);
});

test('CLI: --safelist protects a pattern from deletion', async () => {
  const safelistFile = path.join(TMP, 'sl.json');
  fs.writeFileSync(safelistFile, JSON.stringify({ version: 1, safelist: ['legacy-*', 'old-banner'] }));
  const out = path.join(TMP, 'out-safelist');
  const r = await runCli([FIXTURE, '--out', out, '--safelist', safelistFile]);
  assert.equal(r.code, 0, r.stderr);
  const cleaned = fs.readFileSync(path.join(out, 'style.cleaned.css'), 'utf8');
  assert.ok(cleaned.includes('.legacy-removed'), 'safelisted pattern must survive');
  assert.ok(cleaned.includes('.old-banner'));
  assert.ok(!cleaned.includes('#old-dialog'), 'unlisted leftovers are still removed');
});

test('CLI: --css explicit stylesheet + --prune-at-rules opt-in removes unused keyframes', async () => {
  const out = path.join(TMP, 'out-css-flag');
  const r = await runCli([path.join(FIXTURE, 'index.html'), '--css', path.join(FIXTURE, 'style.css'), '--out', out, '--prune-at-rules']);
  assert.equal(r.code, 0, r.stderr);
  const cleaned = fs.readFileSync(path.join(out, 'style.cleaned.css'), 'utf8');
  assert.ok(!cleaned.includes('@keyframes unused-spin'), 'opt-in prune should drop unused keyframes');
});

test('CLI: Pro flags are refused without a verified license (fail closed)', async () => {
  for (const flag of [['--tailwind'], ['--pages', '2'], ['--pixel-guard']]) {
    const r = await runCli([FIXTURE, '--out', path.join(TMP, 'out-pro-' + flag[0].replace(/-/g, '')), ...flag]);
    assert.equal(r.code, 1, `${flag.join(' ')} should be refused`);
    assert.ok(r.stderr.includes('Pro feature'), r.stderr);
    assert.ok(r.stderr.includes('license'), r.stderr);
  }
});

test('CLI: Pro --pages 2 crawls both pages and marks the second-page class as used', async () => {
  const out = path.join(TMP, 'out-pages');
  const r = await runCli([FIXTURE, '--out', out, '--pages', '2'], { CSSXRAY_LOCAL_LICENSE_OK: '1', CSSXRAY_LICENSE: 'CX-TEST-CLI' });
  assert.equal(r.code, 0, r.stderr);
  const json = JSON.parse(fs.readFileSync(path.join(out, 'cssxray.json'), 'utf8'));
  assert.equal(json.observation.pages, 2);
  const svs = json.sheets[0].rules.flatMap((x) => x.selectorVerdicts);
  assert.equal(svs.find((s) => s.selector === '.second-page').verdict, 'used');
  assert.equal(svs.find((s) => s.selector === '.about-intro').verdict, 'used');
  assert.equal(svs.find((s) => s.selector === '.legacy-removed').verdict, 'unused');
  // the crawled second page must not duplicate the stylesheet
  assert.equal(json.sheets.length, 1);
});

test('CLI: Pro --pixel-guard passes on truly unused removals and --tailwind writes suggestions', async () => {
  const out = path.join(TMP, 'out-pixel');
  const r = await runCli([FIXTURE, '--out', out, '--pixel-guard', '--tailwind'], { CSSXRAY_LOCAL_LICENSE_OK: '1', CSSXRAY_LICENSE: 'CX-TEST-CLI' });
  assert.equal(r.code, 0, r.stderr);
  const guard = JSON.parse(fs.readFileSync(path.join(out, 'cssxray-pixel-guard.json'), 'utf8'));
  assert.equal(guard.passed, true, JSON.stringify(guard.views));
  assert.equal(guard.views.length, 3);
  assert.ok(guard.views.every((v) => v.diffPixels === 0), JSON.stringify(guard.views));
  const json = JSON.parse(fs.readFileSync(path.join(out, 'cssxray.json'), 'utf8'));
  assert.equal(json.guard.passed, true);
  assert.ok(json.totals.unused >= 6, 'passing guard keeps the unused verdicts');
  const tw = fs.readFileSync(path.join(out, 'cssxray.tailwind.txt'), 'utf8');
  assert.ok(tw.includes('CSS → Tailwind'));
  assert.ok(tw.includes('.site-header'));
});
