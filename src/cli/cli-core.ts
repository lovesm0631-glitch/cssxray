// CLI-only helpers (kept separate so the browser core bundle stays free of Node concerns).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseCss,
  reasonText,
  type AnalysisResult,
  type SheetInput,
} from '../core/index';

export const VERSION = '0.1.0';

export function collectAtRuleQueries(css: string): { media: string[]; supports: string[] } {
  const media = new Set<string>();
  const supports = new Set<string>();
  try {
    const root = parseCss(css);
    root.walkAtRules((at: any) => {
      const name = String(at.name || '').toLowerCase();
      const p = String(at.params || '').trim();
      if (!p) return;
      if (name === 'media') media.add(p);
      if (name === 'supports') supports.add(p);
    });
  } catch {
    /* ignore */
  }
  return { media: Array.from(media), supports: Array.from(supports) };
}

export interface GateSpec {
  metric: string;
  max: number;
}

export function parseGateSpec(spec: string): GateSpec {
  const m = String(spec || '').match(/^([a-z-]+):(-?[\d.]+)$/i);
  if (!m) throw new Error(`Bad --fail-on "${spec}" (expected metric:max, e.g. unused-percent:50)`);
  const metric = m[1].toLowerCase();
  const allowed = ['unused-percent', 'unused-rules', 'unused-bytes', 'review'];
  if (!allowed.includes(metric)) throw new Error(`Unknown --fail-on metric "${metric}". Use: ${allowed.join(', ')}`);
  return { metric, max: Number(m[2]) };
}

export interface GateResult {
  passed: boolean;
  failures: string[];
  values: Record<string, number>;
  specs: GateSpec[];
}

export function evaluateGate(specs: GateSpec[], result: AnalysisResult): GateResult {
  const values: Record<string, number> = {
    'unused-percent': result.totals.savedPercent,
    'unused-rules': result.totals.unused,
    'unused-bytes': result.totals.savedBytes,
    review: result.totals.review,
  };
  const failures: string[] = [];
  for (const s of specs) {
    const v = values[s.metric];
    if (v > s.max) failures.push(`${s.metric} ${v} > ${s.max}`);
  }
  return { passed: failures.length === 0, failures, values, specs };
}

export function buildSarif(result: AnalysisResult, sheets: SheetInput[]): Record<string, any> {
  const nameByIndex = new Map<number, string>();
  const uriFor = (sheetName: string, i: number) => {
    if (nameByIndex.has(i)) return nameByIndex.get(i)!;
    const exists = sheets.some((s) => s.name === sheetName);
    const uri = exists ? sheetName : `style.css`;
    nameByIndex.set(i, uri);
    return uri;
  };
  const results: any[] = [];
  result.sheets.forEach((sheet, i) => {
    const uri = uriFor(sheet.name, i);
    for (const rule of sheet.rules) {
      if (rule.verdict !== 'unused') continue;
      if (rule.kind === 'rule') {
        for (const sv of rule.selectorVerdicts) {
          if (sv.verdict !== 'unused') continue;
          results.push({
            ruleId: 'cssxray/verified-unused',
            level: 'warning',
            message: { text: `Verified unused CSS selector: ${sv.selector} — ${reasonText('en', sv.reason, { prefix: sv.dynamicPrefix })}` },
            locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: rule.line } } }],
          });
        }
      } else {
        results.push({
          ruleId: 'cssxray/verified-unused',
          level: 'warning',
          message: { text: `Verified unused ${rule.selector} — ${reasonText('en', rule.reason)}` },
          locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: rule.line } } }],
        });
      }
    }
  });
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'CSS X-Ray',
            version: VERSION,
            informationUri: 'https://github.com/lovesm0631-glitch/cssxray',
            rules: [
              {
                id: 'cssxray/verified-unused',
                name: 'VerifiedUnusedCss',
                shortDescription: { text: 'CSS rule that matched nothing across every explored viewport and state and has no token in the DOM or source.' },
                helpUri: 'https://github.com/lovesm0631-glitch/cssxray#readme',
                defaultConfiguration: { level: 'warning' },
              },
            ],
          },
        },
        results,
      },
    ],
  };
}

export function findChromeExecutable(): string | null {
  const env = process.env;
  const explicit = env.CSSXRAY_CHROME || env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || env.CHROME_PATH;
  if (explicit && fs.existsSync(explicit)) return explicit;
  const candidates: string[] = [];
  const cacheDirs = [
    path.join(env.HOME || os.homedir(), '.cache/ms-playwright'),
    path.join(env.LOCALAPPDATA || '', 'ms-playwright'),
    path.join(env.HOME || os.homedir(), 'Library/Caches/ms-playwright'),
  ];
  for (const dir of cacheDirs) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        if (!/^chromium-\d+$/.test(entry)) continue;
        candidates.push(path.join(dir, entry, 'chrome-linux64/chrome'));
        candidates.push(path.join(dir, entry, 'chrome-linux/chrome'));
        candidates.push(path.join(dir, entry, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'));
        candidates.push(path.join(dir, entry, 'chrome-win/chrome.exe'));
      }
    } catch {
      /* ignore */
    }
  }
  candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable');
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export interface CliLicenseVerdict {
  valid: boolean;
  reason: string;
  email?: string;
}

/**
 * Verifies a Pro license key against Gumroad (fail closed).
 * - No key → not_found.
 * - No product id configured → not_configured (unless the documented local test switch is set).
 * - refunded / chargebacked / subscription ended → rejected.
 */
export async function verifyCliLicense(
  key: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<CliLicenseVerdict> {
  const licenseKey = String(key || '').trim();
  if (!licenseKey) return { valid: false, reason: 'not_found' };
  if (env.CSSXRAY_LOCAL_LICENSE_OK === '1' && /^CX-TEST-/.test(licenseKey)) {
    return { valid: true, reason: 'test', email: 'test@cssxray.local' };
  }
  const productId = String(env.CSSXRAY_GUMROAD_PRODUCT_ID || '').trim();
  if (!productId) return { valid: false, reason: 'not_configured' };
  if (licenseKey.length > 128) return { valid: false, reason: 'not_found' };
  try {
    const body = new URLSearchParams({ product_id: productId, license_key: licenseKey, increment_uses_count: 'false' });
    const signal = typeof AbortSignal !== 'undefined' && (AbortSignal as any).timeout ? (AbortSignal as any).timeout(12000) : undefined;
    const res = await fetchImpl('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      signal,
    });
    const data: any = await res.json().catch(() => null);
    if (!res.ok || !data || !data.success) {
      const text = String((data && data.message) || '').toLowerCase();
      if (text.includes('refund')) return { valid: false, reason: 'refunded' };
      if (text.includes('chargeback') || text.includes('dispute')) return { valid: false, reason: 'chargebacked' };
      if (res.status >= 500) return { valid: false, reason: 'failed' };
      return { valid: false, reason: 'not_found' };
    }
    const p = data.purchase || {};
    if (p.refunded) return { valid: false, reason: 'refunded' };
    if (p.chargebacked || p.disputed) return { valid: false, reason: 'chargebacked' };
    if (p.subscription_ended_at) return { valid: false, reason: 'ended' };
    return { valid: true, reason: 'ok', email: p.email };
  } catch {
    return { valid: false, reason: 'failed' };
  }
}
