// CSS X-Ray — shared types for the core engine (browser + CLI + tests).

export type Verdict = 'unused' | 'review' | 'used';

export interface Viewport {
  id: string;
  width: number;
  height: number;
}

export const DEFAULT_VIEWPORTS: Viewport[] = [
  { id: '1920', width: 1920, height: 1080 },
  { id: '768', width: 768, height: 1024 },
  { id: '375', width: 375, height: 812 },
];

export interface SelectorVerdict {
  selector: string;
  verdict: Verdict;
  /** machine reason code (the UI turns it into a sentence) */
  reason: string;
  classes: string[];
  ids: string[];
  tags: string[];
  attrs: string[];
  pseudoClasses: string[];
  pseudoElements: string[];
  /** direct matches observed in the DOM across the exploration (null = no DOM observation supplied) */
  matched: number | null;
  /** matches of the base selector (state / pseudo-element selectors stripped) */
  baseMatched: number | null;
  /** token appears somewhere in the HTML / JS / JSON source text */
  inSource: boolean;
  /** the dynamic prefix that covered this class, e.g. "btn-" */
  dynamicPrefix: string | null;
  safelisted: boolean;
  invalid?: boolean;
}

export type RuleKind =
  | 'rule'
  | 'keyframes'
  | 'font-face'
  | 'property'
  | 'import'
  | 'charset'
  | 'namespace'
  | 'layer'
  | 'page'
  | 'counter-style'
  | 'unknown';

export interface RuleVerdict {
  id: string;
  kind: RuleKind;
  index: number;
  /** display label: selector for style rules, "@keyframes name" etc. for at-rules */
  selector: string;
  atRules: string[];
  selectorVerdicts: SelectorVerdict[];
  verdict: Verdict;
  reason: string;
  line: number;
  declarations: number;
  bytes: number;
  keptBytes: number;
  removedSelectors: string[];
  keptSelectors: string[];
  /** deletable only with the opt-in flag (keyframes, font-face, @property, counter-style) */
  optIn?: boolean;
  meta?: Record<string, string | number | boolean>;
}

export interface CustomPropertyInfo {
  declared: string[];
  used: string[];
  unused: string[];
}

export interface SheetReport {
  name: string;
  bytesBefore: number;
  bytesAfter: number;
  rulesTotal: number;
  counts: { unused: number; review: number; used: number };
  rules: RuleVerdict[];
  customProperties: CustomPropertyInfo;
  warnings: string[];
}

export interface AnalysisTotals {
  bytesBefore: number;
  bytesAfter: number;
  savedBytes: number;
  savedPercent: number;
  rulesTotal: number;
  unused: number;
  review: number;
  used: number;
}

export interface ObservationSummary {
  viewports: string[];
  pages: number;
  clicks: number;
  focuses: number;
  scrolls: number;
  hovers: number;
  classes: number;
  ids: number;
  matchedSelectors: number;
  scriptsBlocked: boolean;
  stateSweep: boolean;
  hasDomEvidence: boolean;
}

export interface AnalysisResult {
  sheets: SheetReport[];
  totals: AnalysisTotals;
  viewports: string[];
  observation: ObservationSummary;
  warnings: string[];
  guard?: { passed: boolean; changed: number; detail?: string };
}

export interface Observation {
  classes: Record<string, number>;
  ids: Record<string, number>;
  tags: Record<string, number>;
  attrs: Record<string, number>;
  attrValues: Record<string, number>;
  /** normalized selector string -> direct match count observed */
  matched: Record<string, number>;
  /** normalized selector string -> base-selector match count observed */
  baseMatched: Record<string, number>;
  invalidSelectors: string[];
  sourceText: string;
  dynamicPrefixes: string[];
  viewports: string[];
  /** media query text -> { active: was it active in at least one viewport } */
  media: Record<string, { active: boolean; at: string[] }>;
  /** @supports params -> result */
  supports: Record<string, boolean>;
  clicks: number;
  focuses: number;
  scrolls: number;
  hovers: number;
  pages: number;
  scriptsBlocked: boolean;
  stateSweep: boolean;
  hasDomEvidence: boolean;
}

export interface SafelistFile {
  version: 1;
  generatedBy?: string;
  note?: string;
  safelist: string[];
}

export interface AnalyzeOptions {
  viewports?: Viewport[];
  safelist?: SafelistFile | string[] | null;
  /** opt-in: also delete unreferenced @keyframes / @font-face / @property / @counter-style */
  pruneAtRules?: boolean;
}
