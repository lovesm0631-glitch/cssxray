// CSS X-Ray — core public API (works in the browser bundle and in Node).
export * from './types';
export type { SheetInput } from './analyze';
export type { ExplorerProbe } from './selector';
export {
  parseCss,
  CssParseError,
  analyze,
  collectStyleSelectors,
  normalizeObservation,
  normalizeSafelist,
  isSafelisted,
  globToRegExp,
  resolveNestedSelectors,
  buildCleanedCss,
  rewriteWithRecords,
  downgradeUnusedToReview,
  applyGuardResult,
  findSelectorVerdict,
  extractDynamicPrefixes,
} from './analyze';
export {
  parseSelector,
  splitSelectorList,
  stripPseudoElements,
  stripStatePseudos,
  baseSelector,
  selectorProbe,
  buildProbes,
  extractDynamicPrefixes as extractDynamicPrefixesFromSource,
  findDynamicPrefix,
  STATE_PSEUDOS,
} from './selector';
export { evaluateMediaAcross, evalMediaQueryAt, isMediaQueryPlainSize } from './media';
export { buildDiff, buildSafelistDraft, buildReportHtml, reportSummaryForTest } from './clean';
export { reasonText, REASON_TEXT } from './reasons';
export {
  runExplorer,
  mergeEvidence,
  emptyEvidence,
  type ExploreOptions,
  type ExploreEvidence,
} from './explore';
export {
  declToUtilities,
  cssToTailwind,
  tailwindToCss,
  extractClassTokens,
  utilityToDecls,
  COLOR_HEX,
  COLOR_NAME_BY_HEX,
} from './tailwind';
export { byteLength, byteStats, fmtKb, escapeHtml, mentionsToken, normalizeSelector } from './util';
