// Human-readable explanations for every verdict reason code (EN / KO).
export const REASON_TEXT: { en: Record<string, string>; ko: Record<string, string> } = {
  en: {
    matched: 'Matched elements in the explored DOM.',
    'state-element-present': 'Base element exists — this state rule can apply when the state occurs.',
    'pseudo-element-present': 'Base element exists — this pseudo-element style applies to it.',
    'tokens-present': 'Class / id / tag tokens exist in the DOM or source (no per-selector match data).',
    root: ':root rules carry theme or custom properties and are always preserved.',
    safelisted: 'Matched a safelist pattern.',
    'at-rule-referenced': 'Referenced by an animation, font-family, var() or list-style declaration.',
    'at-rule-preserved': 'At-rule order / import is always preserved.',
    'unknown-preserved': 'Unknown syntax — kept as-is with a warning.',
    'keyframes-opt-in': 'No animation uses this @keyframes — kept by default (opt-in to remove).',
    'font-face-opt-in': 'No font-family uses this @font-face — kept by default (opt-in to remove).',
    'property-opt-in': 'No var() uses this @property — kept by default (opt-in to remove).',
    'counter-style-opt-in': 'No list-style uses this @counter-style — kept by default (opt-in to remove).',
    'page-print': '@page applies when printing — kept.',
    'pseudo-state': 'State pseudo-class (:hover / :focus / …): the base selector never matched — kept for review.',
    'pseudo-element': 'Pseudo-element (::before / ::after / …): the base selector never matched — kept for review.',
    'in-source': 'The name appears in the page or script source but was not seen in the DOM.',
    'dynamic-pattern': 'Matches a dynamic class pattern in the source (e.g. {prefix}…) — may be added at runtime.',
    conditional: 'Inside a conditional block (@media print / prefers-* / @supports / @container) that was not observed.',
    'no-evidence': '0 matches across every viewport and state explored; no class / id / attribute token in the DOM or source.',
    'invalid-selector': 'Selector could not be parsed — kept for review.',
    guard: 'Downgraded to Review because the render guard detected a change.',
    partial: 'Part of this selector list is unused; only those selectors were removed.',
  },
  ko: {
    matched: '탐색한 DOM에서 실제로 매칭된 요소가 있어요.',
    'state-element-present': '기준 요소가 DOM에 있어요 — 상태가 되면 이 규칙이 적용될 수 있어요.',
    'pseudo-element-present': '기준 요소가 DOM에 있어요 — 이 의사 요소 스타일이 적용돼요.',
    'tokens-present': '클래스·id·태그 토큰이 DOM 또는 소스에 있어요 (선택자별 매칭 데이터 없음).',
    root: ':root 규칙은 테마·CSS 변수를 담으므로 항상 보존해요.',
    safelisted: 'safelist 패턴에 걸렸어요.',
    'at-rule-referenced': 'animation·font-family·var()·list-style에서 참조되고 있어요.',
    'at-rule-preserved': '순서·import 규칙이라 항상 보존해요.',
    'unknown-preserved': '알 수 없는 구문이라 경고와 함께 원문 그대로 보존했어요.',
    'keyframes-opt-in': '어떤 animation도 이 @keyframes를 쓰지 않아요 — 기본 보존(옵트인 시에만 삭제).',
    'font-face-opt-in': '어떤 font-family도 이 @font-face를 쓰지 않아요 — 기본 보존(옵트인 시에만 삭제).',
    'property-opt-in': '어떤 var()도 이 @property를 쓰지 않아요 — 기본 보존(옵트인 시에만 삭제).',
    'counter-style-opt-in': '어떤 list-style도 이 @counter-style을 쓰지 않아요 — 기본 보존(옵트인 시에만 삭제).',
    'page-print': '@page는 인쇄할 때 적용돼요 — 보존.',
    'pseudo-state': '상태 의사 클래스(:hover·:focus 등)인데 기준 선택자가 한 번도 매칭되지 않았어요 — 검토용으로 유지.',
    'pseudo-element': '의사 요소(::before·::after 등)인데 기준 선택자가 한 번도 매칭되지 않았어요 — 검토용으로 유지.',
    'in-source': '페이지·스크립트 소스 문자열에는 나타나지만 DOM에서는 보이지 않았어요.',
    'dynamic-pattern': '소스의 동적 클래스 패턴({prefix}…)과 일치해요 — 런타임에 붙을 수 있어요.',
    conditional: '조건부 블록(@media print·prefers-*·@supports·@container) 안이라 관측되지 않았어요.',
    'no-evidence': '탐색한 모든 뷰포트·상태에서 0회 매칭, DOM과 소스에 클래스·id·속성 토큰도 없어요.',
    'invalid-selector': '선택자를 해석하지 못했어요 — 검토용으로 유지.',
    guard: '렌더 가드가 변경을 감지해 검토(Review)로 강등했어요.',
    partial: '선택자 목록 일부만 미사용이라 그 선택자만 제거했어요.',
  },
};

export function reasonText(lang: 'en' | 'ko', code: string, vars?: { prefix?: string | null }): string {
  const table = REASON_TEXT[lang] || REASON_TEXT.en;
  const raw = table[code] || table['no-evidence'] || code;
  return vars && vars.prefix ? raw.replace('{prefix}', vars.prefix) : raw.replace(/\s*\(e\.g\. \{prefix\}…\)/, '').replace(/\(\{prefix\}…\)\s*/, '');
}
