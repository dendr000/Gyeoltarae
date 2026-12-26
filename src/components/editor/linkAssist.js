// Copyright (c) dendr000. MIT License.
// [[문서 링크]]와 [[파일: 이미지]]를 치는 중인지 살피고, 닫은 링크를 실제 문서 이름으로 바꾸는 함수.
import { stripLeadingNumber } from '../../lib/displayName.js'
import { replaceRange } from '../../lib/textareaEdit.js'

// [[분류:...]]/[[자료:...]]/[[별칭:...]]/[[파일:...]] are reserved link-target
// prefixes (see lib/wiki/links.js's RESERVED_LINK_PREFIX_RE) — never auto-rewrite those.
const RESERVED_LINK_PREFIX_RE = /^(분류|자료|틀|별칭|파일):/

// True when the cursor sits right before a `]]` that closes a `[[` earlier
// on the same line, with nothing but plain link content between them (no
// other [[/]] in the way). Used to let Enter "exit" an in-progress wikilink
// instead of breaking it across two lines — see the Enter handler below.
export function isInsideWikiLink(textarea) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return false
  const value = textarea.value
  if (value.slice(pos, pos + 2) !== ']]') return false
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const before = value.slice(lineStart, pos)
  const openIdx = before.lastIndexOf('[[')
  if (openIdx === -1) return false
  const inner = before.slice(openIdx + 2)
  return !inner.includes('[[') && !inner.includes(']]')
}

// Right after the user types the `]]` that closes a [[문서명]] (or
// [[문서명|표시명]]) wikilink, checks whether 문서명 resolves to exactly one
// doc whose REAL file name is different — either it has a leading order
// number ("0891 치고마") the typed text left out, or 문서명 was really a
// [[별칭:...]] declared inside some other, differently-named doc (real
// namu wiki style: no separate "0891 치고마" stub, just an alias declared
// inside "0892 우라오스") — and if so, rewrites the link in place to point
// at that real name ([[치고마]] -> [[0892 우라오스]]). If the author didn't
// already write their own |표시명, one showing the real name's number-
// stripped form is added too ([[0892 우라오스|우라오스]]), so the visible
// text reads clean even though the link now targets the exact file. A name
// that already matches exactly (most docs, since only order-numbered ones
// like 전국도감 entries or aliased ones differ) is left untouched. Returns
// true if it rewrote anything (the caller should skip its own onChange
// call in that case — replaceRange already fired it).
export function maybeAutoResolveLink(textarea, docIndex, onChange) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return false
  const value = textarea.value
  if (value.slice(pos - 2, pos) !== ']]') return false

  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const before = value.slice(lineStart, pos - 2)
  const openIdx = before.lastIndexOf('[[')
  if (openIdx === -1) return false
  const inner = before.slice(openIdx + 2)
  if (inner.includes('[[') || inner.includes(']]')) return false

  const pipeIdx = inner.indexOf('|')
  const target = (pipeIdx === -1 ? inner : inner.slice(0, pipeIdx)).trim()
  if (!target || RESERVED_LINK_PREFIX_RE.test(target)) return false

  const candidates = docIndex[target]
  if (candidates?.length !== 1 || candidates[0].name === target) return false

  const realName = candidates[0].name
  const strippedName = stripLeadingNumber(realName)
  const labelPart = pipeIdx !== -1 ? inner.slice(pipeIdx) : strippedName !== realName ? `|${strippedName}` : ''
  const start = lineStart + openIdx + 2
  const end = start + inner.length
  const replacement = `${realName}${labelPart}`
  replaceRange(textarea, start, end, replacement, onChange)
  requestAnimationFrame(() => {
    textarea.focus()
    const newPos = start + replacement.length + 2
    textarea.setSelectionRange(newPos, newPos)
  })
  return true
}

const FILE_REF_OPEN_TOKEN = '[[파일:'

// True while the cursor sits somewhere inside a just-opened [[파일:... on
// the current line, before any closing ]] or a |width — that's exactly the
// window where "which registered image did you mean" is still an open
// question worth suggesting answers for. Returns the range of the partial
// name typed so far (so a picked suggestion can replace just that part).
export function detectFileRefQuery(textarea) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return null
  const value = textarea.value
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const upToCursor = value.slice(lineStart, pos)
  const openIdx = upToCursor.lastIndexOf(FILE_REF_OPEN_TOKEN)
  if (openIdx === -1) return null
  const afterOpen = upToCursor.slice(openIdx + FILE_REF_OPEN_TOKEN.length)
  if (afterOpen.includes('[[') || afterOpen.includes(']]') || afterOpen.includes('|')) return null
  return { start: lineStart + openIdx + FILE_REF_OPEN_TOKEN.length, end: pos, query: afterOpen }
}
