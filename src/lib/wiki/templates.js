// Copyright (c) dendr000. MIT License.
// 틀 펼치기(매개변수·조건·include)
import { tokenizeIfExpr, parseIfExpr, evalIfStatements, isFalsy, toDisplayString } from '../ifExpr.js'
import { escapeHtml } from './htmlEscape.js'

// --- Template (틀) expansion ---
//
// Runs as a plain text→text macro pass BEFORE line-based parsing, so a
// template's own block-level content (headings, tables, lists...) becomes
// real markup in the surrounding document instead of having to be stuffed
// into one inline HTML fragment. {{틀:이름|...}} and [include(이름, ...)]
// both resolve against the same 틀 space.
//
// Braces/parens are depth-counted (not just regex-matched) so a parameter
// value can itself contain a nested template call, e.g.
// {{틀:카드|내용={{틀:강조|텍스트=중요}}}}.

function findBalancedEnd(text, openIndex, openTok, closeTok) {
  let depth = 0
  let i = openIndex
  while (i < text.length) {
    if (text.startsWith(openTok, i)) {
      depth += 1
      i += openTok.length
      continue
    }
    if (text.startsWith(closeTok, i)) {
      depth -= 1
      i += closeTok.length
      if (depth === 0) return i
      continue
    }
    i += 1
  }
  return -1
}

// Splits on `sep` only at depth 0 (not inside a nested {{...}} call), so a
// parameter value containing another template call doesn't get cut in half.
function splitTopLevel(text, sep) {
  const parts = []
  let depth = 0
  let current = ''
  let i = 0
  while (i < text.length) {
    if (text.startsWith('{{', i)) {
      depth += 1
      current += '{{'
      i += 2
      continue
    }
    if (text.startsWith('}}', i)) {
      depth -= 1
      current += '}}'
      i += 2
      continue
    }
    if (text[i] === sep && depth === 0) {
      parts.push(current)
      current = ''
      i += 1
      continue
    }
    current += text[i]
    i += 1
  }
  parts.push(current)
  return parts
}

const PARAM_KEY_RE = /^[A-Za-z0-9_가-힣]+$/

// "이름|k=v|posArg" -> { name, params: {k:'v', 1:'posArg'} }. Unnamed args
// get sequential numeric keys (1, 2, ...), same as real namu wiki.
function parseCallArgs(inner, argSep) {
  const parts = splitTopLevel(inner, argSep).map((p) => p)
  const name = (parts[0] ?? '').trim()
  const params = {}
  let posIndex = 1
  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i]
    const eqIdx = part.indexOf('=')
    const key = eqIdx > 0 ? part.slice(0, eqIdx).trim() : ''
    // Real namu wiki trims both sides of a passed value (문법 도움말/심화
    // §17: "값에 좌우 공백이 제거되므로") — matters here since a multi-line
    // [include(...)] call (common for anything with more than a couple of
    // params) puts a newline right after the comma before the next key.
    if (eqIdx > 0 && PARAM_KEY_RE.test(key)) {
      params[key] = part.slice(eqIdx + 1).trim()
    } else {
      params[String(posIndex)] = part.trim()
      posIndex += 1
    }
  }
  return { name, params }
}

// {{{매개변수}}} / {{{매개변수|기본값}}} inside a template's own body. Plain
// identifiers only — {{{+1 ...}}}/{{{#색상 ...}}}/{{{#!...}}} all start with
// a non-identifier character so they never match this and keep working
// exactly as before, even inside a template.
const TEMPLATE_PARAM_RE = /\{\{\{([A-Za-z0-9_가-힣]+)(?:\|([^{}]*))?\}\}\}/g

export function substituteParams(body, params) {
  return body.replace(TEMPLATE_PARAM_RE, (whole, key, fallback) =>
    Object.prototype.hasOwnProperty.call(params, key) ? params[key] : (fallback ?? ''),
  )
}

// @매개변수@ / @매개변수=기본값@ — real namu wiki's own parameter syntax
// (나무위키:문법 도움말/심화 §17), unlike substituteParams above (which
// 결타래 had first, of uncertain authenticity, and keeps for backward
// compatibility). "기본값" only applies when the caller never mentioned
// this name at all — a param explicitly passed as empty ("이름=,") stays
// empty, matching real behavior and the "@이름=b@속성:값;" trick real
// templates use to conditionally include exactly one CSS declaration among
// many (see the header comment's Template section for why that isn't a
// separate feature of its own).
const AT_PARAM_RE = /@([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)(?:=([^@]*))?@/y

// Single left-to-right pass over `text` interleaving {{{#!if 조건식}}}
// evaluation and @매개변수@ substitution, so both see the same, currently-
// mutating `variables` in the order they actually appear in the source — a
// variable an earlier {{{#!if}}} assigns needs to be visible to a LATER
// @변수@ (or another {{{#!if}}}) further down the same template body (문법
// 도움말/심화 §18.2's "이하 if 문법 선언 시에도 계속 유지됩니다"); doing "resolve
// every {{{#!if}}} first, then substitute every @@ " as two separate passes
// would get that wrong wherever the same variable's value changes partway
// through. `variables` starts as (a fresh copy of) the call's own params —
// mutated in place by assignment expressions inside {{{#!if}}} — so it
// keeps working correctly across the recursive calls this makes into a
// kept if-block's own content (findBalancedEnd's generic {{{/}}} depth
// counting treats a NESTED {{{#!if}}} exactly like any other nested triple-
// brace construct, so it's naturally captured as part of the outer block's
// raw content and gets its own independent evaluation once recursed into).
function expandParamsAndConditionals(text, variables) {
  let out = ''
  let i = 0
  while (i < text.length) {
    if (text.startsWith('{{{#!if', i) && /[\s\n]/.test(text[i + 7] ?? '\n')) {
      const lineEnd = text.indexOf('\n', i)
      const headerEnd = lineEnd === -1 ? text.length : lineEnd
      const exprSource = text.slice(i + 7, headerEnd).trim()
      const bodyStart = lineEnd === -1 ? text.length : lineEnd + 1
      const close = findBalancedEnd(text, i, '{{{', '}}}')
      if (close === -1) {
        out += text[i]
        i += 1
        continue
      }
      const content = text.slice(bodyStart, Math.max(bodyStart, close - 3))
      let shown = false
      try {
        shown = !isFalsy(evalIfStatements(parseIfExpr(tokenizeIfExpr(exprSource)), variables))
      } catch {
        shown = false
      }
      if (shown) out += expandParamsAndConditionals(content, variables)
      i = close
      continue
    }
    if (text[i] === '@') {
      AT_PARAM_RE.lastIndex = i
      const m = AT_PARAM_RE.exec(text)
      if (m && m.index === i) {
        const [, key, fallback] = m
        const has = Object.prototype.hasOwnProperty.call(variables, key)
        out += has ? toDisplayString(variables[key]) : (fallback ?? '')
        i = AT_PARAM_RE.lastIndex
        continue
      }
    }
    out += text[i]
    i += 1
  }
  return out
}

// expandTemplates runs as plain text→text substitution BEFORE the line-based
// parser (and its escapeHtml-ing applyInline pass), so injecting real HTML
// for a missing template here would just get escaped back into literal
// text. A placeholder token (same trick as TOC_PLACEHOLDER) survives that
// pass unescaped, then gets swapped for the actual <span> once at the very
// end of parseWikiText, after all HTML has been generated.
function missingTemplatePlaceholder(name) {
  return `@@WIKIDESK_TEMPLATE_MISSING:${encodeURIComponent(name)}@@`
}

export function renderMissingTemplate(name) {
  return `<span class="template-missing" data-template="${escapeHtml(name)}">[틀:${escapeHtml(name)}] 없음</span>`
}

// Runs a called 틀's own body through both parameter systems — real namu
// wiki's (@매개변수@/{{{#!if}}}, see expandParamsAndConditionals) and
// 결타래's earlier one (substituteParams's {{{매개변수}}}/
// {{{매개변수|기본값}}}, kept for backward compatibility) — before the
// result gets recursively re-scanned for further {{틀:...}}/[include(...)]
// calls. { ...params } since expandParamsAndConditionals mutates its
// variables object for {{{#!if}}} assignments and this call's own params
// must not leak into a sibling or parent call's.
export function expandTemplateBody(rawText, params) {
  return substituteParams(expandParamsAndConditionals(rawText, { ...params }), params)
}

export function expandTemplates(text, templateIndex, depth = 0) {
  if (!text) return text
  // Circular/self-referential templates would otherwise recurse forever.
  if (depth > 8) return text

  let result = ''
  let i = 0
  while (i < text.length) {
    if (text.startsWith('{{틀:', i)) {
      const end = findBalancedEnd(text, i, '{{', '}}')
      if (end === -1) {
        result += text[i]
        i += 1
        continue
      }
      const inner = text.slice(i + 4, end - 2)
      const { name, params } = parseCallArgs(inner, '|')
      const entry = templateIndex?.[name]
      result += entry?.rawText
        ? expandTemplates(expandTemplateBody(entry.rawText, params), templateIndex, depth + 1)
        : missingTemplatePlaceholder(name)
      i = end
      continue
    }
    if (text.startsWith('[include(', i)) {
      const openParen = i + 8
      const end = findBalancedEnd(text, openParen, '(', ')')
      if (end === -1 || text[end] !== ']') {
        result += text[i]
        i += 1
        continue
      }
      const inner = text.slice(openParen + 1, end - 1)
      const { name: rawName, params } = parseCallArgs(inner, ',')
      const name = stripTemplatePrefix(rawName)
      const entry = templateIndex?.[name]
      result += entry?.rawText
        ? expandTemplates(expandTemplateBody(entry.rawText, params), templateIndex, depth + 1)
        : missingTemplatePlaceholder(name)
      i = end + 1
      continue
    }
    result += text[i]
    i += 1
  }
  return result
}

// Which 틀 names a document actually calls, for the "이 틀을 사용하는 문서"
// backlink list — doesn't need full param-aware parsing, just the names.
const TEMPLATE_CALL_NAME_RE = /\{\{틀:([^|}]+)[|}]/g
const INCLUDE_CALL_NAME_RE = /\[include\(\s*([^,)]+)\s*[,)]/g

// [include(...)]'s target has no delimiter of its own to consume a "틀:"
// prefix the way {{틀:이름}}'s literal "{{틀:" already does — and real namu
// wiki's own page titles for templates genuinely start with "틀:", so
// pasting a real namu wiki [include(틀:이름, ...)] call verbatim (as
// opposed to typing [include(이름, ...)] by hand the 결타래-native way)
// is completely normal and needs to resolve to the same 틀 either way.
function stripTemplatePrefix(name) {
  return name.replace(/^틀:/, '')
}

export function extractTemplateRefs(source) {
  const names = new Set()
  for (const m of (source ?? '').matchAll(TEMPLATE_CALL_NAME_RE)) names.add(m[1].trim())
  for (const m of (source ?? '').matchAll(INCLUDE_CALL_NAME_RE)) names.add(stripTemplatePrefix(m[1].trim()))
  return [...names]
}
