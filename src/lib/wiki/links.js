// Copyright (c) dendr000. MIT License.
// [[문서명]] 링크가 가리키는 문서 찾기와 링크 HTML
import { lookupDocCandidates } from '../docLink.js'
import { escapeHtml } from './htmlEscape.js'

// Turns an arbitrary anchor/heading name into something safe to use as an
// HTML id — used for both explicit [anchor(이름)] points and (via
// slugifyHeading below) headings, so a [[문서명#이름]] link can compute the
// exact same id purely from the text it's given, with no lookup needed. No
// uniqueness enforcement: two headings/anchors that happen to share the
// same name produce the same id, and a link to that name lands on whichever
// one is first in the DOM — a graceful-enough fallback for a rare case
// rather than something worth a cross-document anchor index over.
export function slugifyName(name) {
  return name.replace(/[^\w가-힣-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'x'
}

// 분류:/자료:/별칭:/파일: are already stripped out of the body before this
// ever runs (분류/별칭 removed from cleanedSource, 자료/파일 consumed whole
// when alone on its own line — see parseWikiText). 틀: never collides since
// it's {{틀:...}}, curly not square brackets. This guard only matters for
// the rarer case those prefixes show up INLINE mid-sentence (not alone on a
// line) — without it they'd otherwise look like ordinary broken wikilinks
// pointing at a document literally named e.g. "자료:기술/번개펀치".
export const RESERVED_LINK_PREFIX_RE = /^(분류|자료|틀|별칭|파일):/

// Pure "what does this name point at" resolution — no HTML, no DOM. Shared
// by [[문서명]]/[[문서명#제목]] wikilinks and (see renderImageBlock)
// [[파일:이름|link=...]] image links, so both agree on exactly what counts
// as a match/miss/ambiguity and neither has to re-derive it. Anything new
// that needs "turn a name into a link" later (자료 카드 링크 등) should
// reuse this instead of writing another copy of the docIndex lookup.
export function resolveLinkTarget(trimmedTarget, docIndex) {
  const hashIdx = trimmedTarget.indexOf('#')
  const anchorName = hashIdx === -1 ? null : trimmedTarget.slice(hashIdx + 1).trim()
  const docPart = hashIdx === -1 ? trimmedTarget : trimmedTarget.slice(0, hashIdx).trim()

  if (anchorName && !docPart) {
    return { type: 'same-doc-anchor', anchorName, anchorSlug: slugifyName(anchorName) }
  }
  if (anchorName) {
    const anchorDocCandidates = lookupDocCandidates(docPart, docIndex)
    if (anchorDocCandidates?.length === 1) {
      return { type: 'anchor', doc: anchorDocCandidates[0], anchorName, anchorSlug: slugifyName(anchorName) }
    }
    // docPart didn't resolve to exactly one doc — no point remembering an
    // anchor for a document that isn't found (or is ambiguous) to jump
    // into, so fall through and resolve docPart as an ordinary doc link.
  }

  const lookupTarget = anchorName ? docPart : trimmedTarget
  // 이름이 그대로 있거나, 없으면 [[문서명(폴더명)]] 으로 보고 그 폴더의 문서를 찾는다(lib/docLink.js).
  const candidates = lookupDocCandidates(lookupTarget, docIndex)
  if (candidates.length === 1) return { type: 'doc', doc: candidates[0] }
  if (candidates.length > 1) return { type: 'ambiguous', target: lookupTarget, candidateCount: candidates.length }
  return { type: 'missing', target: lookupTarget }
}

// Turns a resolveLinkTarget result into HTML, wrapping whatever innerHtml
// the caller hands it — plain escaped text for a normal wikilink, or an
// <img> for an image link (see renderImageBlock) — so a link's target can
// be text or a picture with zero extra branching here. The click handling
// for every one of these classes already lives in ViewerPane.jsx's
// handleWikiContentClick; adding a new kind of linkable content never needs
// changes there as long as it renders through this function.
export function renderResolvedLink(resolved, innerHtml) {
  switch (resolved.type) {
    case 'doc':
      return (
        `<a href="#" class="wiki-link" data-doc-path="${escapeHtml(resolved.doc.path)}" ` +
        `data-doc-name="${escapeHtml(resolved.doc.name)}">${innerHtml}</a>`
      )
    case 'anchor':
      return (
        `<a href="#" class="wiki-anchor-link" data-doc-path="${escapeHtml(resolved.doc.path)}" ` +
        `data-doc-name="${escapeHtml(resolved.doc.name)}" data-anchor-name="${escapeHtml(resolved.anchorSlug)}">${innerHtml}</a>`
      )
    case 'same-doc-anchor':
      return `<a href="#" class="wiki-anchor-link" data-anchor-name="${escapeHtml(resolved.anchorSlug)}">${innerHtml}</a>`
    case 'ambiguous':
      return (
        `<span class="wiki-link-ambiguous" data-doc-target="${escapeHtml(resolved.target)}" ` +
        `title="문서 ${resolved.candidateCount}개와 일치 — 클릭해서 선택">${innerHtml}</span>`
      )
    default:
      return (
        `<span class="wiki-link-missing" data-doc-target="${escapeHtml(resolved.target)}" ` +
        `title="문서가 없습니다 — 클릭해서 만들기">${innerHtml}</span>`
      )
  }
}
