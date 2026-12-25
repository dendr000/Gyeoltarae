// Copyright (c) dendr000. MIT License.
// 사전 파일(디스크 쪽) 고치기. 화면은 "무엇을 넣고 뺄지"만 보내고, 여기서 디스크의 사전을 바로 읽어 그 위에 적용한다.
// 화면이 들고 있던 사본으로 파일 전체를 덮어쓰는 길은 일부러 두지 않는다(사본이 비었거나 낡았으면 사전이 통째로 사라진다).
import fs from 'node:fs'
import path from 'node:path'
import { applyDictChange } from '../shared/dictText.js'
import { HISTORY_DIR_NAME, isSnapshotId, pickSnapshotsToPrune, snapshotTimeMs, uniqueSnapshotId } from '../shared/docHistory.js'
import { DICT_DIR_NAME, dictFilePath, readDictFile } from './fileSystem.js'

// 사전은 몇 MB 라서 문서처럼 자주 남기지 않는다: 하루에 한 번, 최근 10개.
export const DICT_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000
export const MAX_DICT_BACKUPS = 10

export function dictBackupDir(workspacePath) {
  return path.join(workspacePath, HISTORY_DIR_NAME, DICT_DIR_NAME, '사전.txt')
}

function backupIfDue(workspacePath, text, now) {
  if (text === '') return
  const dir = dictBackupDir(workspacePath)
  fs.mkdirSync(dir, { recursive: true })
  const ids = fs.readdirSync(dir).filter(isSnapshotId).sort()
  const newest = ids.at(-1)
  if (newest && now.getTime() - snapshotTimeMs(newest) < DICT_BACKUP_INTERVAL_MS) return
  const id = uniqueSnapshotId(now, ids)
  writeWhole(path.join(dir, id), text)
  for (const old of pickSnapshotsToPrune([...ids, id], MAX_DICT_BACKUPS)) fs.rmSync(path.join(dir, old), { force: true })
}

// 옆에 임시 파일로 다 쓴 뒤 이름을 바꿔치기한다. 쓰는 도중 꺼져도 원래 파일은 온전하다.
function writeWhole(filePath, text) {
  const tmpPath = `${filePath}.tmp`
  try {
    fs.writeFileSync(tmpPath, text, 'utf-8')
    fs.renameSync(tmpPath, filePath)
  } catch (err) {
    fs.rmSync(tmpPath, { force: true })
    throw err
  }
}

// change: { add: [{ word, translation }], remove: { word, translation } }. 돌려주는 값: { added, removed }.
// 읽기에 실패하면(파일이 없는 것은 빈 사전) 오류를 던지고 아무것도 쓰지 않는다. 백업 실패는 저장을 막지 않는다.
export function updateDictFile(workspacePath, change, now = new Date()) {
  const current = readDictFile(workspacePath)
  const { text, added, removed } = applyDictChange(current, change)
  if (added === 0 && removed === 0) return { added, removed }
  try {
    backupIfDue(workspacePath, current, now)
  } catch (err) {
    console.error('[dict:update] 사전 백업을 남기지 못했습니다:', err)
  }
  const filePath = dictFilePath(workspacePath)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  writeWhole(filePath, text)
  return { added, removed }
}
