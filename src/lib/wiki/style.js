// Copyright (c) dendr000. MIT License.
// 문서가 적은 모양(style·색·크기·클래스)에서 안전한 것만 통과시킨다

// Allowlist for {{{#!wiki style="..."}}}. Anything not listed here is
// silently dropped rather than passed through, so this stays safe even as
// the underlying regex checks evolve — properties that can break out of the
// content box (position, top/left/right/bottom, z-index) or load external
// resources (url()) are simply never in the allowed set.
const ALLOWED_STYLE_PROPS = new Set([
  'color', 'background', 'background-color', 'background-image', 'background-clip', '-webkit-background-clip',
  'text-align', 'letter-spacing', 'word-spacing', 'word-break', 'text-transform', 'text-shadow', 'text-decoration', 'white-space', 'vertical-align',
  'border', 'border-top', 'border-bottom', 'border-left', 'border-right',
  'border-radius', 'border-color', 'border-width', 'border-style',
  'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right',
  'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'width', 'max-width', 'min-width', 'height', 'max-height', 'min-height',
  'float', 'display', 'font-family', 'font-style', 'font-size', 'font-weight', 'line-height', 'opacity',
])
const ALLOWED_DISPLAY_VALUES = new Set(['block', 'inline', 'inline-block', 'table', 'table-cell', 'table-row', 'none', 'flex', 'inline-flex'])
const GRADIENT_FN_RE = /^(repeating-)?(linear|radial|conic)-gradient\(.+\)$/i
const PLAIN_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([^)]+\)|transparent|none|text)$/
const LIGHT_DARK_FN_RE = /^light-dark\(.+\)$/i

function sanitizeStyleValue(prop, rawValue) {
  let value = rawValue.trim()
  if (!value || value.length > 300) return null
  // "값1,값2" 형태면 light-dark()로 변환 시도 — 실제 색상이 들어가는
  // 속성이 아닌 곳에 이 결과가 들어가면 브라우저가 그 선언 하나만 조용히
  // 무시하므로, 속성 이름별로 미리 걸러낼 필요 없이 값 모양만 보고
  // 일괄 시도해도 안전함. 그라데이션 함수처럼 쉼표가 여러 개인 값은 앞
  // 두 조각이 색상으로 검증 안 되니 자연스럽게 원래 값 그대로 통과함.
  if (value.includes(',')) {
    const lightDark = withLightDark(value, safeColorSingle)
    if (lightDark) value = lightDark
  }
  const lower = value.toLowerCase()
  if (
    lower.includes('url(') ||
    lower.includes('expression(') ||
    lower.includes('javascript:') ||
    lower.includes('@import') ||
    lower.includes('</') ||
    lower.includes('<script')
  ) {
    return null
  }
  if (prop === 'display' && !ALLOWED_DISPLAY_VALUES.has(lower)) return null
  if (
    (prop === 'background' || prop === 'background-image') &&
    !(GRADIENT_FN_RE.test(value) || PLAIN_COLOR_RE.test(value) || LIGHT_DARK_FN_RE.test(value))
  ) {
    return null
  }
  return value
}

export function sanitizeStyleString(styleStr) {
  const out = []
  for (const decl of styleStr.split(';')) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue
    const safeValue = sanitizeStyleValue(prop, decl.slice(idx + 1))
    if (safeValue) out.push(`${prop}: ${safeValue}`)
  }
  return out.join('; ')
}

// {{{#!style\n.className { prop: value; }\n}}} — only bare .className rule
// selectors are recognized (anything else, like a bare element/id/attribute
// selector that could reach outside the rendered document, just silently
// doesn't match and gets dropped, same philosophy as sanitizeStyleString);
// each rule's own declarations still go through sanitizeStyleString.
const STYLE_DECL_RULE_RE = /\.([a-zA-Z][\w-]*)\s*\{([^}]*)\}/g

export function sanitizeGlobalStyleBlock(body) {
  const rules = []
  for (const m of body.matchAll(STYLE_DECL_RULE_RE)) {
    const declBody = sanitizeStyleString(m[2])
    if (declBody) rules.push(`.${m[1]} { ${declBody} }`)
  }
  return rules.join('\n')
}

// {{{#!wiki ...}}}'s header can carry more than just style="..." (lang=,
// tag=) in any order — pulling every key="value" pair into a map once is
// simpler than one growing regex per attribute combination. Values that
// aren't recognized (unknown tag, malformed lang code) are just dropped by
// each attribute's own caller below rather than here, same "silently drop
// what isn't explicitly allowed" approach as sanitizeStyleString.
export function parseWikiAttrs(header) {
  const attrs = {}
  for (const m of header.matchAll(/(\w+)="([^"]*)"/g)) attrs[m[1]] = m[2]
  return attrs
}

// div (block) and span (inline) are the only two tags {{{#!wiki tag="..."}}}
// can choose between — both are inert (no href/src/on* surface), so there's
// no XSS concern in letting the author pick between them the way real namu
// wiki does for wrapping inline content without forcing a line break.
export const ALLOWED_WIKI_TAGS = new Set(['div', 'span'])
export const LANG_CODE_RE = /^[a-zA-Z]{2,3}(-[a-zA-Z]{2,8})?$/
// A single CSS class name — used everywhere a class from a {{{#!style}}}
// declaration gets referenced back ({{{#!wiki class="..."}}}, <rowclass=>,
// <tableclass=>), so a stray quote or space in the source can't break out
// of the class="..." attribute it ends up interpolated into. Korean is
// allowed in both the leading and rest position (same reasoning as
// PARAM_KEY_RE below) — real namu wiki templates name classes in Korean
// just as often as they do template parameters (e.g. .태그, .수치-outer).
export const CLASS_NAME_RE = /^[a-zA-Z_가-힣][\w가-힣-]*$/

// Callers pass colors both with a leading # (e.g. table <bgcolor=#fff>, where
// the # is part of the captured attribute value) and without one (e.g. the
// {{{#fff text}}} inline span, where the # is consumed by the outer regex
// match rather than the capture group) — normalize both to a single form.
function safeColorSingle(value) {
  const hex = value.replace(/^#/, '')
  if (/^[0-9a-fA-F]{3,8}$/.test(hex)) return `#${hex}`
  if (/^[a-zA-Z]{3,20}$/.test(value)) return value
  return null
}

// "값1,값2" → light-dark(값1, 값2), using the CSS function so the browser
// itself (not this parser) decides which one applies — no dark-mode JS
// needed on 결타래's end. Both halves have to pass validateSingle on
// their own; if only one does, that one's used alone rather than losing
// the color entirely (same "salvage what's safe" spirit as the rest of
// this sanitizer), and if the value has no comma at all this is just
// validateSingle(value) with nothing extra happening.
function withLightDark(value, validateSingle) {
  if (!value.includes(',')) return validateSingle(value)
  const [light, dark] = value.split(',').map((v) => v.trim())
  const safeLight = validateSingle(light)
  const safeDark = validateSingle(dark)
  if (safeLight && safeDark) return `light-dark(${safeLight}, ${safeDark})`
  return safeLight || null
}

// Table attrs (<bgcolor=...> etc.) and the inline {{{#색상}}} span both
// route through this, so "색1,색2" dual light/dark values work in both
// places for free. See withLightDark for the actual light-dark() logic.
export function safeColor(value) {
  return withLightDark(value, safeColorSingle)
}

// 배경색만 정한 칸의 글자색. 밝은 배경에 테마의 밝은 글자(다크 모드)나 어두운 배경에 어두운 글자(라이트 모드)가 겹쳐 읽을 수 없게 되는 것을 막는다.
// #rgb / #rrggbb(알파는 무시) 한 가지 값일 때만 계산한다 — 색 이름이나 "밝은색,어두운색" 쌍은 작성자가 테마별로 맞춘 값이라 그대로 둔다.
export function contrastTextColor(bg) {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(bg ?? '')
  if (!m) return null
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const lin = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  // 검정 글자와의 대비 (lum+0.05)/0.05 가 흰 글자와의 대비 1.05/(lum+0.05) 보다 크면 어두운 글자
  return (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? '#1a1a1a' : '#f5f5f5'
}

export function safeLength(value) {
  if (/^\d{1,4}(px|%)?$/.test(value)) return /%|px$/.test(value) ? value : `${value}px`
  return null
}
