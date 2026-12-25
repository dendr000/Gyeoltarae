// Copyright (c) dendr000. MIT License.
// 문서 이력(디스크 쪽): 문서를 덮어쓰기 직전의 옛 글을 <작업 폴더>/.wikidesk-history/<문서 상대 경로>/<시각>.md 로 남긴다.
// 남길지 말지의 규칙과 이름 규칙은 shared/docHistory.js. 이력 처리가 실패해도 문서 저장은 막지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import {
  HISTORY_DIR_NAME,
  isSnapshotId,
  pickSnapshotsToPrune,
  relativeDocPath,
  shouldSnapshot,
  snapshotId,
  snapshotTimeMs,
  uniqueSnapshotId,
} from '../shared/docHistory.js'
import { isSaveConflict } from '../shared/saveConflict.js'
import { writeFileWhole } from './atomicWrite.js'
import { isSameEntry } from './fileSystem.js'

// 문서 하나의 이력 폴더. 작업 폴더 밖의 문서이거나 작업 폴더가 없으면 null.
export function historyDirOf(workspacePath, filePath) {
  if (!workspacePath) return null
  const rel = relativeDocPath(workspacePath, filePath)
  return rel ? path.join(workspacePath, HISTORY_DIR_NAME, ...rel.split('/')) : null
}

function sortedIds(dir) {
  try {
    return fs.readdirSync(dir).filter(isSnapshotId).sort()
  } catch {
    return []
  }
}

function writeSnapshotFile(dir, content, now) {
  fs.mkdirSync(dir, { recursive: true })
  const ids = sortedIds(dir)
  const id = uniqueSnapshotId(now, ids)
  writeFileWhole(path.join(dir, id), content)
  for (const old of pickSnapshotsToPrune([...ids, id])) fs.rmSync(path.join(dir, old), { force: true })
  return id
}

// 지금 디스크에 있는 글을 간격과 상관없이 사본으로 남긴다(되돌리기·링크 갱신 직전). content 를 주면 디스크의 글 대신 그 글을 남긴다. 남겼으면 사본 이름, 아니면 null.
export function snapshotNow(workspacePath, filePath, now = new Date(), { content } = {}) {
  const dir = historyDirOf(workspacePath, filePath)
  if (!dir) return null
  try {
    const current = content ?? fs.readFileSync(filePath, 'utf-8')
    if (current === '') return null
    const ids = sortedIds(dir)
    const newest = ids.at(-1)
    if (newest && fs.readFileSync(path.join(dir, newest), 'utf-8') === current) return newest
    return writeSnapshotFile(dir, current, now)
  } catch {
    return null
  }
}

// 문서를 저장한다. 저장 직전에 규칙(shouldSnapshot)에 맞으면 옛 글을 사본으로 남긴다. 이력 처리는 오류가 나도 무시한다.
// expected(이 창이 마지막으로 읽거나 쓴 글)를 주면, 그사이 파일이 바뀌었을 때 쓰지 않고 { conflict: true, disk: 지금 글 } 을 돌려준다.
export function writeDocWithHistory(workspacePath, filePath, content, now = new Date(), { expected } = {}) {
  const dir = historyDirOf(workspacePath, filePath)
  let previous = null
  try {
    previous = fs.readFileSync(filePath, 'utf-8')
  } catch {
    previous = null
  }
  if (isSaveConflict({ disk: previous, expected, next: content })) return { conflict: true, disk: previous }
  if (dir) {
    try {
      const newest = sortedIds(dir).at(-1)
      const lastSnapshotMs = newest ? snapshotTimeMs(newest) : null
      if (shouldSnapshot({ previous, next: content, lastSnapshotMs, nowMs: now.getTime() })) writeSnapshotFile(dir, previous, now)
    } catch {
      /* 이력 실패는 저장을 막지 않는다 */
    }
  }
  writeFileWhole(filePath, content)
  return { conflict: false }
}

// 사본 목록(최신이 맨 앞): [{ id, size }]
export function listSnapshots(workspacePath, filePath) {
  const dir = historyDirOf(workspacePath, filePath)
  if (!dir) return []
  return sortedIds(dir)
    .reverse()
    .map((id) => {
      let size = 0
      try {
        size = fs.statSync(path.join(dir, id)).size
      } catch {
        size = 0
      }
      return { id, size }
    })
}

// 사본 한 개의 글. 이름 형식이 틀리거나 없으면 null(이름으로 다른 경로를 가리키지 못하게 형식부터 확인한다).
export function readSnapshot(workspacePath, filePath, id) {
  const dir = historyDirOf(workspacePath, filePath)
  if (!dir || !isSnapshotId(id)) return null
  try {
    return fs.readFileSync(path.join(dir, id), 'utf-8')
  } catch {
    return null
  }
}

// 문서(또는 폴더)의 이름을 바꾸거나 옮긴 뒤에 불러, 이력 폴더도 같이 옮긴다. 옮겼으면 true.
// 이름 바꾸기는 있던 문서를 덮지 않으므로, 옮길 곳에 이미 있는 이력은 예전에 지운 문서의 것이다. 새 문서의 기록으로 보이지 않게
// "<이름>.지운문서-<시각>" 으로 따로 둔다(지우지는 않는다).
export function moveHistory(workspacePath, oldPath, newPath, now = new Date()) {
  const from = historyDirOf(workspacePath, oldPath)
  const to = historyDirOf(workspacePath, newPath)
  if (!from || !to || from === to) return false
  try {
    const hasOwn = fs.existsSync(from)
    // 대소문자만 바꾼 이름이면 from 과 to 가 같은 폴더라 따로 둘 것이 없다.
    if (fs.existsSync(to) && !(hasOwn && isSameEntry(from, to))) fs.renameSync(to, `${to}.지운문서-${snapshotId(now).replace(/\.md$/, '')}`)
    if (!hasOwn) return false
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.renameSync(from, to)
    return true
  } catch {
    return false
  }
}
