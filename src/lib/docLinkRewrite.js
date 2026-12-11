// Copyright (c) dendr000. MIT License.
import { lookupDocCandidates, docLinkFor, parentFolderName } from './docLink.js'
import { stripLeadingNumber } from './displayName.js'
import { inlineCodeLineRanges } from './inlineCode.js'
import { isCodeFenceClose, matchCodeFenceOpen } from './codeFence.js'

// 문서(또는 폴더)의 이름을 바꾸거나 옮길 때, 다른 문서의 [[링크]] 를 새 이름으로 같이 고치는 규칙(순수 함수, tests/lib/docLinkRewrite.test.js).
//   - 바꿀 링크: [[이름]], [[이름|표시]], [[이름#제목]], [[이름(폴더)]], 그림의 |link=이름. 지금 그 문서 하나로 풀리는 링크만 바꾼다
//     (같은 이름이 여럿이라 애매한 링크, 없는 문서 링크, 분류:/자료:/파일: 같은 다른 공간 링크는 건드리지 않는다).
//   - 코드블록(```)·글 속 코드(`...`, {{{...}}}) 안은 예시일 수 있어 건드리지 않는다.
//   - 표시 글자(|뒤)와 #제목은 그대로 두고 문서 이름 부분만 바꾼다. 쓴 모양(번호 포함 이름/번호를 뗀 이름, (폴더) 꼬리)을 되도록 유지한다.
//   - 바꾼 링크가 새 색인에서도 그 문서 하나로 풀리는지 확인하고, 안 풀리면 docLinkFor 가 만든 이름을 쓴다.
// moves 는 Map(옛 경로 -> 새 경로) 이다(문서 하나, 또는 폴더를 옮길 때 그 안의 모든 문서).

const DOC_EXT_RE = /\.md$/i
const WIKILINK_RE = /\[\[([^\]\n]+)\]\]/g
const OTHER_SPACE_RE = /^(분류|자료|파일|틀|include)\s*:/

export function nameOfPath(filePath) {
  const base = String(filePath).split(/[\\/]/).pop() ?? ''
  return base.replace(DOC_EXT_RE, '')
}

// 옛 색인(docIndex)에서 moves 를 적용한 새 색인을 만든다. 색인 규칙은 store 의 rebuildIndexes 와 같다(이름과 번호를 뗀 이름 둘 다 키).
export function simulateDocIndex(oldIndex, moves) {
  const docs = new Map()
  for (const list of Object.values(oldIndex ?? {})) {
    for (const d of list) {
      const newPath = moves.get(d.path) ?? d.path
      docs.set(newPath, { path: newPath, name: moves.has(d.path) ? nameOfPath(newPath) : d.name })
    }
  }
  const index = {}
  const add = (key, doc) => {
    if (!key) return
    if (!Object.hasOwn(index, key)) index[key] = []
    if (!index[key].some((d) => d.path === doc.path)) index[key].push(doc)
  }
  for (const doc of docs.values()) {
    add(doc.name, doc)
    const stripped = stripLeadingNumber(doc.name)
    if (stripped !== doc.name) add(stripped, doc)
  }
  return index
}

function sameStyleName(base, oldName, newName) {
  if (base === oldName) return newName
  if (base === stripLeadingNumber(oldName)) return stripLeadingNumber(newName)
  return base
}

function sameStyleFolder(qualifier, oldFolder, newFolder) {
  if (qualifier === oldFolder) return newFolder
  if (qualifier === stripLeadingNumber(oldFolder)) return stripLeadingNumber(newFolder)
  return qualifier
}

function resolvesTo(target, index, path) {
  const found = lookupDocCandidates(target, index)
  return found.length === 1 && found[0].path === path
}

// 링크의 문서 이름 부분(앞뒤 공백 포함 가능)을 새 이름으로. 바꿀 필요가 없으면 같은 글을 돌려준다.
function rewriteDocPart(docPart, ctx) {
  const trimmed = docPart.trim()
  if (!trimmed) return docPart
  const found = lookupDocCandidates(trimmed, ctx.oldIndex)
  if (found.length !== 1) return docPart
  const doc = found[0]
  const newPath = ctx.moves.get(doc.path)
  if (!newPath) return docPart
  if (resolvesTo(trimmed, ctx.newIndex, newPath)) return docPart

  const oldName = doc.name
  const newName = nameOfPath(newPath)
  const oldFolder = parentFolderName(doc.path)
  const newFolder = parentFolderName(newPath)
  let candidate = null
  if (Object.hasOwn(ctx.oldIndex, trimmed)) {
    candidate = sameStyleName(trimmed, oldName, newName)
  } else {
    // "이름(폴더)" 꼴: lookupDocCandidates 와 같은 순서로 나눠 보아 그 문서로 풀리는 나눔을 찾는다.
    for (let open = trimmed.indexOf('('); open !== -1; open = trimmed.indexOf('(', open + 1)) {
      const base = trimmed.slice(0, open).trim()
      const qualifier = trimmed.slice(open + 1, -1).trim()
      if (!base || !qualifier || !trimmed.endsWith(')')) continue
      if (resolvesTo(trimmed, ctx.oldIndex, doc.path) && Object.hasOwn(ctx.oldIndex, base)) {
        candidate = `${sameStyleName(base, oldName, newName)}(${sameStyleFolder(qualifier, oldFolder, newFolder)})`
        break
      }
    }
  }
  if (!candidate || !resolvesTo(candidate, ctx.newIndex, newPath)) {
    const fallback = docLinkFor({ path: newPath, name: newName }, ctx.newIndex).slice(2, -2)
    candidate = fallback
  }
  const lead = docPart.match(/^\s*/)[0]
  const tail = docPart.match(/\s*$/)[0]
  return `${lead}${candidate}${tail}`
}

// [[...]] 안쪽 글(대상|표시)을 고친다.
function rewriteInner(inner, ctx) {
  const parts = inner.split('|')
  const target = parts[0]
  if (OTHER_SPACE_RE.test(target.trim())) {
    // [[파일:이름|옵션|link=문서]] — 그림 링크의 link= 대상만 문서 링크처럼 고친다.
    if (!/^파일\s*:/.test(target.trim())) return inner
    let changed = false
    const next = parts.map((part, i) => {
      if (i === 0) return part
      const m = part.match(/^(\s*link=)(.*)$/)
      if (!m) return part
      const fixed = rewriteTarget(m[2], ctx)
      if (fixed !== m[2]) changed = true
      return `${m[1]}${fixed}`
    })
    return changed ? next.join('|') : inner
  }
  const fixed = rewriteTarget(target, ctx)
  if (fixed === target) return inner
  return [fixed, ...parts.slice(1)].join('|')
}

// "문서#제목" 에서 문서 부분만 고친다. 같은 문서 안 #제목 링크는 그대로.
function rewriteTarget(target, ctx) {
  const hash = target.indexOf('#')
  if (hash === -1) return rewriteDocPart(target, ctx)
  const docPart = target.slice(0, hash)
  if (!docPart.trim()) return target
  return rewriteDocPart(docPart, ctx) + target.slice(hash)
}

// 한 줄에서 코드 범위를 뺀 곳의 링크만 고친다.
function rewriteLine(line, ranges, ctx) {
  if (!line.includes('[[')) return line
  return line.replace(WIKILINK_RE, (whole, inner, offset) => {
    if (ranges.some(([s, e]) => offset >= s && offset < e)) return whole
    const next = rewriteInner(inner, ctx)
    return next === inner ? whole : `[[${next}]]`
  })
}

// 글 전체의 링크를 고친다. { content, count }: count 는 바뀐 링크 개수.
export function rewriteDocLinks(content, { oldIndex, newIndex, moves }) {
  if (typeof content !== 'string' || !content.includes('[[') || !moves || moves.size === 0) return { content, count: 0 }
  const ctx = { oldIndex, newIndex, moves }
  const rangesPerLine = inlineCodeLineRanges(content)
  // 코드블록(```) 안의 줄은 inlineCodeLineRanges 가 빈 목록을 주므로 따로 구분한다(같은 펜스 규칙: lib/codeFence.js).
  const fenceFree = new Set()
  let open = null
  const lines = content.split('\n')
  lines.forEach((raw, i) => {
    const line = raw.replace(/\r$/, '')
    if (open !== null) {
      if (isCodeFenceClose(line, open.ticks)) open = null
      return
    }
    open = matchCodeFenceOpen(line)
    if (open === null) fenceFree.add(i)
  })
  let count = 0
  const out = lines.map((line, i) => {
    if (!fenceFree.has(i)) return line
    const next = rewriteLine(line, rangesPerLine[i] ?? [], ctx)
    if (next !== line) count += countChangedLinks(line, next)
    return next
  })
  return count === 0 ? { content, count: 0 } : { content: out.join('\n'), count }
}

function countChangedLinks(before, after) {
  const a = [...before.matchAll(WIKILINK_RE)].map((m) => m[0])
  const b = [...after.matchAll(WIKILINK_RE)].map((m) => m[0])
  let n = 0
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) n += 1
  return n
}
