// Copyright (c) dendr000. MIT License.
// 한 줄 안의 꾸밈(굵게·색·각주·링크·글 속 코드)
import { footnoteRegExp } from '../footnoteSyntax.js'
import { INLINE_BACKTICK_CODE_RE, INLINE_BRACE_CODE_RE } from '../inlineCode.js'
import { escapeHtml, unescapeHtml } from './htmlEscape.js'
import { safeColor } from './style.js'
import { slugifyName, RESERVED_LINK_PREFIX_RE, resolveLinkTarget, renderResolvedLink } from './links.js'

// 글 속 코드 — `{{{ 코드 }}}` (한 줄) 와 `백틱 코드`. 안의 글은 위키 문법으로 해석하지 않고 글자 그대로 코드 모양으로 보여 준다(SQL 의 `*`·`''`,
// 파이썬의 `__init__`, C 의 `자료형*` 같은 글이 기울임·밑줄로 바뀌지 않게). 찾는 규칙(정규식)은 lib/inlineCode.js — 편집기의 배경 색칠과 같다.
const CODE_TOKEN_RE = /@@WDCODE(\d+)@@/g

export function applyInline(text, footnotes, docIndex = {}) {
  // 코드는 가장 먼저 꺼내 자리 표시 글자로 바꿔 둔다 — 아래의 각주·링크·꾸밈 처리가 코드 안을 건드리지 못하게. 맨 끝에서 코드 모양으로 되돌린다.
  // 각주 안에 들어 있는 코드는 각주를 따로 그릴 때(팝오버·각주 목록) 원래 글로 되돌려 넘겨, 그쪽 호출이 다시 코드로 처리한다.
  const codeRaw = []
  const codeHtml = []
  const restoreCodeSource = (s) => s.replace(CODE_TOKEN_RE, (m, i) => codeRaw[Number(i)] ?? m)
  const stashCode = (whole, content, trim) => {
    // 백틱 코드 안에 먼저 꺼낸 {{{ }}} 코드의 자리 표시가 들어 있을 수 있다 — 원문으로 되돌려 저장해야 화면에 자리 표시가 새지 않는다.
    const rawContent = restoreCodeSource(content)
    const shown = trim ? rawContent.trim() : rawContent
    if (shown === '') return whole
    codeRaw.push(restoreCodeSource(whole))
    codeHtml.push(`<code class="wiki-inline-code">${escapeHtml(shown)}</code>`)
    return `@@WDCODE${codeRaw.length - 1}@@`
  }
  text = text
    .replace(INLINE_BRACE_CODE_RE, (whole, content) => stashCode(whole, content, true))
    .replace(INLINE_BACKTICK_CODE_RE, (whole, content) => stashCode(whole, content, false))

  // Footnotes are pulled out of the RAW (still-unescaped) source first,
  // before escapeHtml runs below — each match is swapped for a plain-ASCII
  // placeholder token so escapeHtml can't touch it, and the footnote's own
  // body is rendered right here (via a fresh recursive applyInline call, so
  // its own '''굵게'''/링크/[br] etc. all work) from that same raw text.
  // Doing this on already-escaped text instead (as this used to) double-
  // escapes entities in the footnote body. The capture group's shape —
  // (?:\[br\]|[^\]])* instead of a plain [^\]]* — matters too: a plain
  // [^\]]* would stop at the ] that closes a [br] macro INSIDE the
  // footnote, silently truncating everything after it and leaking the rest
  // as plain text in the body (실제 버그: "각주 안에 [br]을 쓰면 뒤 내용이
  // 잘리고 새어 나옴"). Trying \[br\] as a whole token first lets it skip
  // over that macro intact; only a real closing ] (not part of a [br])
  // still ends the footnote. 각주 위에 마우스를 올리면 나무위키처럼 내용이
  // 바로 뜨는 팝오버(wiki-footnote-popover)도 여기서 같이 만듦 — 클릭하면
  // 여전히 최하단 각주 목록으로도 이동함(각주가 길어 팝오버에 다 안 보일
  // 때의 대안).
  const footnoteHtmlByMarker = []
  // 각주 모양(내용 안의 [br]·[[링크]]·[0] 은 닫는 표시가 아님)은 lib/footnoteSyntax.js — 편집기의 각주 색칠과 같은 규칙이다.
  const withFootnoteMarkers = text.replace(footnoteRegExp(true), (_m, rawBody) => {
    const rawContent = restoreCodeSource(rawBody)
    footnotes.push(rawContent)
    const n = footnotes.length
    const popoverHtml = applyInline(rawContent, [], docIndex)
    const marker = `@@WD_FOOTNOTE_${footnoteHtmlByMarker.length}@@`
    footnoteHtmlByMarker.push(
      `<sup class="wiki-footnote" data-footnote="${n}">` +
        `<a href="#fn-${n}" id="fn-back-${n}">${n}</a>` +
        `<span class="wiki-footnote-popover" contenteditable="false">${popoverHtml}</span>` +
        `</sup>`,
    )
    return marker
  })

  let out = escapeHtml(withFootnoteMarkers)
  footnoteHtmlByMarker.forEach((html, i) => {
    out = out.replace(`@@WD_FOOTNOTE_${i}@@`, html)
  })

  // [br] — explicit line break (실제 나무위키 매크로). 문단 안에 그냥 줄바꿈을 쳐서는
  // 반영이 안 됨(HTML처럼 일반 공백으로 뭉개짐 — 특히 각주([* 내용])는 한 줄로 뭉쳐 보이는
  // 게 기본이라 줄바꿈을 넣고 싶으면 이 매크로가 사실상 유일한 방법).
  out = out.replace(/\[br\]/g, '<br>')

  // [pagecount] — 지금 워크스페이스의 문서 수(나무위키는 사이트 전체 문서 수). docIndex 는 문서 하나를 이름 두 가지(파일 이름과 번호를 뗀 이름)로
  // 색인하므로 경로로 중복을 걷어 한 번만 센다. 인자가 있는 형태([pagecount(...)])는 지원하지 않아 글자 그대로 둔다.
  if (out.includes('[pagecount]')) {
    const paths = new Set(Object.values(docIndex).flat().map((doc) => doc.path))
    out = out.replace(/\[pagecount\]/g, String(paths.size))
  }

  // [anchor(이름)] — an invisible named jump target, for [[#이름]]/
  // [[문서명#이름]] links to point at when there's no heading with that
  // exact text to land on instead (see the wikilink block below).
  out = out.replace(/\[anchor\(([^)]+)\)\]/g, (_m, name) => `<span id="anchor-${slugifyName(name.trim())}" class="wiki-anchor"></span>`)

  // Inline size: {{{+1 text}}} ~ {{{+5}}}, {{{-1}}} ~ {{{-5}}}
  out = out.replace(/\{\{\{([+-])([1-5])\s(.+?)\}\}\}/g, (_m, sign, n, content) => {
    const scale = sign === '+' ? 1 + Number(n) * 0.2 : 1 - Number(n) * 0.12
    return `<span style="font-size:${scale.toFixed(2)}em">${content}</span>`
  })

  // Inline color: {{{#글자색 text}}} or {{{#글자색,#배경색 text}}}
  out = out.replace(
    /\{\{\{#([0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})(?:,#?([0-9a-fA-F]{3,8}|[a-zA-Z]{3,20}))?\s(.+?)\}\}\}/g,
    (_m, fg, bg, content) => {
      const styles = []
      const safeFg = safeColor(fg)
      if (safeFg) styles.push(`color:${safeFg}`)
      if (bg) {
        const safeBg = safeColor(bg)
        if (safeBg) styles.push(`background:${safeBg}`)
      }
      return styles.length ? `<span style="${styles.join(';')}">${content}</span>` : content
    },
  )

  // Wiki links: [[문서명]] resolves against docIndex (built in
  // store/indexes.js's rebuildIndexes from real doc names, and their
  // leading-order-number-stripped form — see lib/displayName.js — so
  // [[치고마]] finds a doc really named "0891 치고마" without the link
  // needing to spell out the number). Zero matches renders as a clickable
  // "missing" placeholder that creates the doc; more than one is ambiguous
  // and lets the reader pick. A #뒷부분 turns it into an anchor link —
  // [[#이름]] jumps within the current document, [[문서명#이름]] opens
  // 문서명 and then jumps (see resolveLinkTarget for exactly how 이름
  // matches a heading or an explicit [anchor(이름)]). All of the actual
  // matching/rendering lives in resolveLinkTarget/renderResolvedLink now —
  // this callback only has to work out the right default display text,
  // since that's the one part specific to a text link (an image link has
  // no such thing — see renderImageBlock).
  out = out.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target, label) => {
    // target 과 label 은 이미 이스케이프된 글이다. 문서를 찾고 링크 속성에 싣는 것은 원래 글자(& 등)로 하고(renderResolvedLink 가 다시 이스케이프한다),
    // 보이는 글자는 이스케이프된 채로 쓴다.
    const trimmedTarget = unescapeHtml(target.trim())
    if (RESERVED_LINK_PREFIX_RE.test(trimmedTarget)) {
      return `<span class="wiki-link-pending" title="이 문법은 그 줄에 단독으로 있어야 동작합니다">${label || target}</span>`
    }
    const resolved = resolveLinkTarget(trimmedTarget, docIndex)
    // "[[#이름]]" should read as "이름", not the hashtag-looking "#이름"
    // its literal target text would otherwise show; a resolved cross-doc
    // anchor shows "문서명#이름" (trimmedTarget) since naming which doc
    // it jumps into is useful there. Anything else (plain doc link, or an
    // anchor that couldn't resolve and fell back to a plain doc lookup)
    // uses the original untrimmed target, same as always.
    const displayText =
      resolved.type === 'same-doc-anchor'
        ? label || escapeHtml(resolved.anchorName)
        : resolved.type === 'anchor'
          ? label || escapeHtml(trimmedTarget)
          : label || target
    return renderResolvedLink(resolved, displayText)
  })

  // 꾸밈 표시. 곱셈·포인터·SQL 글(`a*2 > b*3`, `자료형* 포인터명`, `SELECT * FROM`, `'' OR x = ''`)을 기울임으로 오해하지 않도록
  // 여는 표시 바로 뒤와 닫는 표시 바로 앞은 공백이 아니어야 한다. 한 줄 별표(*)는 더해서 ① 여는 별표 앞이 글자·숫자·`)`·`]` 가 아니고
  // ② 안에 글자나 숫자가 있어야 한다(`*(*(배열명))` 처럼 괄호만 낀 경우 제외). `--취소--` 는 여는 표시 앞이 숫자·영문이면 취소선이 아니다(`09:00--10:00`).
  out = out.replace(/'''([^'\n]+)'''/g, '<strong>$1</strong>')
  out = out.replace(/\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/''(?=[^\s'])([^'\n]*?[^\s'])''/g, '<em>$1</em>')
  out = out.replace(/(?<![*\p{L}\p{N})\]])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/gu, (whole, content) =>
    /[\p{L}\p{N}]/u.test(content) ? `<em>${content}</em>` : whole,
  )
  out = out.replace(/__([^_\n]+)__/g, '<u>$1</u>')
  out = out.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
  out = out.replace(/(?<![-\dA-Za-z])--([^-\n]+)--(?!-)/g, '<del>$1</del>')
  out = out.replace(/\^\^([^^\n]+)\^\^/g, '<sup>$1</sup>')
  out = out.replace(/,,([^,\n]+),,/g, '<sub>$1</sub>')

  // 맨 처음 꺼내 둔 코드를 코드 모양으로 되돌린다.
  return out.replace(CODE_TOKEN_RE, (m, i) => codeHtml[Number(i)] ?? m)
}

// 제목의 화면용 글(목차에 보임): 꾸밈·링크·색·코드 표시와 각주를 뺀 보이는 글자만. 원문 text 는 [[#제목]] 이동이 맞춰 보는 값이라 따로 둔다.
export function headingLabel(text, docIndex) {
  const withoutFootnotes = text.replace(footnoteRegExp(true), '')
  const shown = applyInline(withoutFootnotes, [], docIndex).replace(/<br>/g, ' ').replace(/<[^>]*>/g, '')
  return unescapeHtml(shown).replace(/\s+/g, ' ').trim()
}
