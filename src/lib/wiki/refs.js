// Copyright (c) dendr000. MIT License.
// 분류·별칭·자료·파일 표시 읽기와 자료 카드·이미지 HTML
import { escapeHtml } from './htmlEscape.js'
import { safeLength } from './style.js'
import { resolveLinkTarget, renderResolvedLink } from './links.js'
import { applyInline } from './inline.js'

export const CATEGORY_LINK_RE = /\[\[분류:([^\]|]+)(?:\|([^\]]*))?\]\]/g

// Pulls every [[분류:이름]] tag out of raw source text, wherever it appears.
// Shared by the renderer (parseWikiText) and the workspace-wide category
// index (store/indexes.js), so both agree on exactly what counts as a tag.
// Membership/parent-category relationships are always keyed by this real
// name — [[분류:이름|출력명]]'s display override (see extractCategoryTags)
// only changes how the badge is labeled, never what it categorizes as.
export function extractCategories(source) {
  const categories = []
  for (const m of (source ?? '').matchAll(CATEGORY_LINK_RE)) {
    const name = m[1].trim()
    if (name) categories.push(name)
  }
  return categories
}

// Same tags, but keeping the optional [[분류:이름|출력명]] display-name
// override for rendering the badge bar — real namu wiki syntax where the
// visible label can differ from the category actually being filed under.
export function extractCategoryTags(source) {
  const tags = []
  for (const m of (source ?? '').matchAll(CATEGORY_LINK_RE)) {
    const name = m[1].trim()
    if (name) tags.push({ name, label: m[2]?.trim() || name })
  }
  return tags
}

export const ALIAS_TAG_RE = /\[\[별칭:([^\]|]+)\]\]/g

// [[별칭:이름]] — a search-only alternate name (e.g. "치고마" as an alias
// for "우라오스", its final evolution), 결타래's own lighter alternative
// to real namu wiki's #redirect. Deliberately NOT a real redirect/page-nav
// feature (see README's "의도적으로 제외한 문법") — it only makes the
// document easier to *find*; opening it always lands on this same document
// so edits happen in the one shared article, never a separate stub page.
// Invisible in the rendered document (stripped like 분류 tags below).
export function extractAliases(source) {
  const aliases = []
  for (const m of (source ?? '').matchAll(ALIAS_TAG_RE)) {
    const name = m[1].trim()
    if (name) aliases.push(name)
  }
  return aliases
}

// [[자료:유형/이름]] on a line by itself pulls in a data entry (기술/특성/
// etc., stored in the dedicated .wikidesk-data space) as a small info card —
// 결타래's own lighter take on namu wiki's 틀 template transclusion, built
// around the case of "define a move/ability once, reuse it on every 포켓몬
// page." Only the standalone-line form renders; inline mid-sentence use is
// left as literal text so there's exactly one place backlinks are counted
// from (see extractDataRefs).
export const DATA_REF_LINE_RE = /^\[\[자료:([^/\]]+)\/([^\]|]+)(?:\|[^\]]*)?\]\]$/

export function extractDataRefs(source) {
  const refs = []
  for (const rawLine of (source ?? '').split(/\r?\n/)) {
    const m = rawLine.trim().match(DATA_REF_LINE_RE)
    if (m) refs.push({ type: m[1].trim(), name: m[2].trim() })
  }
  return refs
}

// A data entry document is just "필드: 값" lines, one per line — no fixed
// schema, so 기술 (이름/타입/위력/설명) and 특성 (이름/설명) can both use it.
export function parseDataFields(source) {
  const fields = []
  for (const rawLine of (source ?? '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim()
    if (key && value) fields.push([key, value])
  }
  return fields
}

export function renderDataCard(type, name, dataIndex) {
  const key = `${type}/${name}`
  const entry = dataIndex?.[key]
  const safeType = escapeHtml(type)
  const safeName = escapeHtml(name)
  if (!entry?.path) {
    return (
      `<div class="data-card data-card-missing" data-type="${safeType}" data-name="${safeName}">` +
      `<span class="data-card-missing-label">[자료: ${safeType}/${safeName}] 없음 — 클릭해서 만들기</span></div>`
    )
  }
  const rows = parseDataFields(entry.rawText)
    .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${applyInline(v, [])}</td></tr>`)
    .join('')
  return (
    `<div class="data-card" data-type="${safeType}" data-name="${safeName}">` +
    `<div class="data-card-header"><span class="data-card-type">${safeType}</span>` +
    `<span class="data-card-name">${escapeHtml(name)}</span></div>` +
    (rows ? `<table class="data-card-fields">${rows}</table>` : '') +
    `</div>`
  )
}

// [[파일:이름]] (선택적으로 [[파일:이름|너비]]) on a line by itself embeds a
// registered image. Unlike 자료/분류, there's no "reference before it
// exists" case worth supporting — an image has to actually be imported
// (via the 이미지 sidebar or the editor's 이미지 toolbar button) before
// there's anything to show, so a missing name just renders a plain notice
// rather than a clickable "만들기" placeholder like renderDataCard's.
export const FILE_REF_LINE_RE = /^\[\[파일:([^\]|]+)(?:\|([^\]]*))?\]\]$/

// `|`로 나눈 나머지 조각들 중 `link=...`이면 클릭 시 이동할 대상으로,
// 아니면(기존 방식 그대로) 너비 값으로 취급 — 순서는 상관없음
// ([[파일:이름|300px|link=문서명]]이든 [[파일:이름|link=문서명|300px]]이든
// 동일하게 동작). 나무위키의 `width=30` 접두사 문법은 의도적으로 미지원 —
// 지금처럼 접두사 없는 `|300px` 형식만 너비로 인식함.
function parseFileRefParams(paramsRaw) {
  if (!paramsRaw) return { width: null, link: null }
  let width = null
  let link = null
  for (const segment of paramsRaw.split('|')) {
    const trimmed = segment.trim()
    const linkMatch = trimmed.match(/^link=(.+)$/)
    if (linkMatch) link = linkMatch[1].trim()
    else if (!width) width = safeLength(trimmed)
  }
  return { width, link }
}

// 음악(mp3)의 재생 막대. 재생·시간 표시는 lib/audioPlayer.js 가 맡는다. 너비·link 옵션은 쓰지 않는다.
// [[파일:이름|반복]] 이면 이 막대로 재생할 때 그 곡만 반복한다(이름 앞에 반복 표시가 붙는다).
function renderAudioBlock(safeName, paramsRaw) {
  const repeat = (paramsRaw ?? '').split('|').some((part) => part.trim() === '반복')
  return (
    `<div class="wiki-audio" data-audio-name="${safeName}" data-state="idle"${repeat ? ' data-repeat="one"' : ''}>` +
    '<button type="button" class="wiki-audio-toggle" aria-label="재생"><span class="wiki-audio-icon"></span></button>' +
    (repeat ? '<span class="wiki-audio-repeat" title="한 곡 반복"></span>' : '') +
    `<span class="wiki-audio-name" title="${safeName}">${safeName}</span>` +
    `<input type="range" class="wiki-audio-seek" aria-label="재생 위치" min="0" max="100" step="any" value="0" disabled />` +
    '<span class="wiki-audio-time">0:00</span></div>'
  )
}

// {{{#!재생목록 제목 | 반복 }}} 의 상자. 안의 음악 줄은 보통 재생 막대이고, 이 상자 안에서 누르면 목록 순서로 이어진다(lib/audioPlayer.js).
export function renderPlaylist({ title, repeat }, bodyHtml) {
  const safeTitle = escapeHtml(title)
  return (
    `<div class="wiki-playlist" data-title="${safeTitle}"${repeat ? ' data-repeat="all"' : ''}>` +
    `<div class="wiki-playlist-head"><span class="wiki-playlist-title" title="${safeTitle}">${safeTitle || '재생목록'}</span>` +
    (repeat ? '<span class="wiki-playlist-repeat">반복</span>' : '') +
    '<button type="button" class="wiki-playlist-play" title="이 목록의 첫 곡부터 재생">처음부터</button></div>' +
    `${bodyHtml}</div>`
  )
}

// `|link=문서명` (또는 `|link=문서명#제목`)이 있으면 resolveLinkTarget/
// renderResolvedLink로 감싸 [[문서명]] 위키링크와 완전히 같은 방식으로
// 클릭 이동/앵커 이동/missing-ambiguous 표시를 재사용함 — 이미지 전용
// 클릭 처리 코드가 ViewerPane.jsx에 따로 필요 없는 이유.
export function renderImageBlock(name, paramsRaw, imageIndex, docIndex) {
  const safeName = escapeHtml(name)
  const entry = imageIndex?.[name]
  if (entry?.kind === 'audio') return renderAudioBlock(safeName, paramsRaw)
  const { width, link } = parseFileRefParams(paramsRaw)
  const style = width ? ` style="width:${width}"` : ''
  const imgHtml = entry?.dataUrl
    ? `<img class="wiki-image" src="${entry.dataUrl}" alt="${safeName}"${style} />`
    : `<div class="wiki-image-missing">[파일: ${safeName}] 없음 — "이미지"나 "음악" 공간에서 먼저 등록하세요</div>`
  if (!link) return imgHtml
  return renderResolvedLink(resolveLinkTarget(link.trim(), docIndex), imgHtml)
}
