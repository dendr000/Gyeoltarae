// Copyright (c) dendr000. MIT License.
import { lookupDocCandidates } from './docLink.js'
import { inRanges, linkScanLines } from './linkScan.js'

// 작업 폴더 전체의 깨진 [[링크]] 점검(순수 함수, tests/lib/brokenLinks.test.js). 화면이 링크를 그릴 때 쓰는 규칙(wikiParser.js 의 resolveLinkTarget)과 같게 찾는다.
//   - missing: 그 이름의 문서가 없다. ambiguous: 같은 이름의 문서가 여럿이라 어느 쪽인지 정해지지 않는다.
//   - [[#제목]](같은 문서 안 이동)과 분류·자료·틀·별칭·파일 같은 다른 공간 링크는 문서 링크가 아니라서 보지 않는다. 그림의 link=문서 는 본다.
//   - 코드블록(```)과 글 속 코드(`...`, {{{...}}}) 안은 예시일 수 있어 보지 않는다.
const WIKILINK_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g
const RESERVED_PREFIX_RE = /^(분류|자료|틀|별칭|파일):/

function docPartOf(target) {
  const hash = target.indexOf('#')
  return (hash === -1 ? target : target.slice(0, hash)).trim()
}

// 문서 이름 하나를 확인해 깨졌으면 { kind, target, count? }, 아니면 null.
function checkTarget(docPart, docIndex) {
  if (!docPart) return null
  const found = lookupDocCandidates(docPart, docIndex)
  if (found.length === 1) return null
  if (found.length === 0) return { kind: 'missing', target: docPart }
  return { kind: 'ambiguous', target: docPart, count: found.length }
}

// 글 한 편의 깨진 링크 목록: [{ kind, target, line(1부터), offset(글 앞에서 링크 시작까지) , count? }] — 글에 나온 순서.
export function findBrokenLinks(content, docIndex) {
  const out = []
  for (const scan of linkScanLines(content)) {
    for (const m of scan.line.matchAll(WIKILINK_RE)) {
      if (inRanges(scan.ranges, m.index)) continue
      const target = m[1].trim()
      const base = { line: scan.index + 1, offset: scan.start + m.index }
      if (RESERVED_PREFIX_RE.test(target)) {
        // 그림 링크의 |link=문서 (|로 나눈 조각 중 link= 로 시작하는 것)만 문서 링크로 본다.
        if (!target.startsWith('파일:') || !m[2]) continue
        for (const part of m[2].split('|')) {
          const linkMatch = part.trim().match(/^link=(.+)$/)
          if (!linkMatch) continue
          const broken = checkTarget(docPartOf(linkMatch[1]), docIndex)
          if (broken) out.push({ ...broken, ...base })
        }
        continue
      }
      const broken = checkTarget(docPartOf(target), docIndex)
      if (broken) out.push({ kind: broken.kind, target: broken.target, ...base, ...(broken.count ? { count: broken.count } : {}) })
    }
  }
  return out
}

// 문서 여러 편({ path, name, content })을 훑어 깨진 링크가 있는 문서만 경로 순으로 묶는다.
// 돌려주는 값: { groups: [{ path, name, issues }], docCount, missing, ambiguous }
export function scanBrokenLinks(docs, docIndex) {
  const groups = []
  let missing = 0
  let ambiguous = 0
  for (const doc of docs) {
    const issues = findBrokenLinks(doc.content, docIndex)
    if (issues.length === 0) continue
    for (const issue of issues) {
      if (issue.kind === 'missing') missing += 1
      else ambiguous += 1
    }
    groups.push({ path: doc.path, name: doc.name, issues })
  }
  groups.sort((a, b) => a.path.localeCompare(b.path, 'ko'))
  return { groups, docCount: docs.length, missing, ambiguous }
}
