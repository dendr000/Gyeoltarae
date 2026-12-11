// Copyright (c) dendr000. MIT License.

// 문서 이력(저장할 때 남기는 이전 글 사본)의 규칙. 메인 프로세스(디스크에 저장), 가짜 API(브라우저 미리보기·시험), 화면이 함께 쓰는
// 순수 함수라서 shared/ 에 둔다. 사본은 "덮어쓰기 직전의 옛 글"이다.
//   - 문서마다 최근 MAX_SNAPSHOTS 개만 남긴다.
//   - 자동 저장은 몇 초마다 일어나므로, 가장 최근 사본이 MIN_INTERVAL_MS 보다 오래됐을 때만 새로 남긴다.
//   - 글이 절반 아래로 확 줄어드는 저장(실수로 지운 경우)은 간격과 상관없이 바로 남긴다.
export const MAX_SNAPSHOTS = 50
export const MIN_INTERVAL_MS = 5 * 60 * 1000
export const BIG_SHRINK_MIN_LENGTH = 200
export const BIG_SHRINK_RATIO = 0.5
export const HISTORY_DIR_NAME = '.wikidesk-history'

// 저장 직전에 옛 글(previous)을 사본으로 남겨야 하는지.
//   previous: 지금 디스크에 있는 글(없으면 null/undefined), next: 새로 쓸 글
//   lastSnapshotMs: 가장 최근 사본의 시각(없으면 null), nowMs: 지금, force: 간격과 상관없이 남기기(되돌리기·링크 갱신 직전)
export function shouldSnapshot({ previous, next, lastSnapshotMs = null, nowMs, force = false }) {
  if (typeof previous !== 'string') return false
  if (previous === '') return false
  if (previous === next) return false
  if (force) return true
  if (lastSnapshotMs == null) return true
  if (previous.length >= BIG_SHRINK_MIN_LENGTH && (next ?? '').length < previous.length * BIG_SHRINK_RATIO) return true
  return nowMs - lastSnapshotMs >= MIN_INTERVAL_MS
}

function pad(n, width = 2) {
  return String(n).padStart(width, '0')
}

// 사본 파일 이름: 20261211-204012-345.md (지역 시각, 이름 순서 = 시간 순서)
export function snapshotId(date) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}.md`
}

export const SNAPSHOT_ID_RE = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})\.md$/

export function isSnapshotId(id) {
  return typeof id === 'string' && SNAPSHOT_ID_RE.test(id)
}

// 사본 이름에서 시각(밀리초)을 꺼낸다. 형식이 틀리면 null.
export function snapshotTimeMs(id) {
  const m = typeof id === 'string' ? id.match(SNAPSHOT_ID_RE) : null
  if (!m) return null
  const [, y, mo, d, h, mi, s, ms] = m.map(Number)
  return new Date(y, mo - 1, d, h, mi, s, ms).getTime()
}

// 이름을 오래된 것 -> 최신 순으로 정렬해, 한도를 넘는 옛 사본(지울 것)을 돌려준다. 형식이 틀린 이름은 건드리지 않는다.
export function pickSnapshotsToPrune(ids, max = MAX_SNAPSHOTS) {
  const valid = ids.filter(isSnapshotId).sort()
  return valid.length > max ? valid.slice(0, valid.length - max) : []
}

// 새 사본 이름이 이미 있으면(같은 밀리초) 한 칸 뒤 시각으로 밀어서 겹치지 않게 한다.
export function uniqueSnapshotId(date, existingIds) {
  const taken = new Set(existingIds)
  let ms = date.getTime()
  let id = snapshotId(new Date(ms))
  while (taken.has(id)) {
    ms += 1
    id = snapshotId(new Date(ms))
  }
  return id
}

// 작업 폴더 기준 상대 경로(구분자 /)로 바꾼다. 작업 폴더 밖이거나 같은 경로면 null.
export function relativeDocPath(workspacePath, filePath) {
  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '')
  const root = norm(workspacePath)
  const file = norm(filePath)
  if (!root || !file.startsWith(`${root}/`)) return null
  const rel = file.slice(root.length + 1)
  if (!rel || rel.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return null
  return rel
}

// 사람이 읽는 표시용 시각: 2026-12-11 20:40
export function formatSnapshotTime(id) {
  const ms = snapshotTimeMs(id)
  if (ms == null) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
