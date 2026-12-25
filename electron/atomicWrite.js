// Copyright (c) dendr000. MIT License.
// 파일을 통째로 안전하게 쓰기. 같은 폴더의 임시 파일에 다 쓴 뒤 이름을 바꿔치기해서, 쓰는 도중 꺼져도 원래 파일이 온전하다.
import fs from 'node:fs'
import path from 'node:path'

const TEMP_PREFIX = '.wikidesk-saving-'
// 다른 프로그램(백신, 동기화, 편집기)이 파일을 열고 있으면 Windows 가 바꿔치기를 거절한다. 보통 금방 풀리므로 잠깐씩 기다렸다 다시 한다.
const RETRY_DELAYS_MS = [10, 20, 40, 80]
const LOCKED_CODES = new Set(['EPERM', 'EACCES', 'EBUSY'])

// 점으로 시작해 문서 목록에는 안 나오고, 폴더 감시도 이 이름을 뺀다(watchIgnore.js).
export function isSavingTempFile(filePath) {
  return path.basename(filePath).startsWith(TEMP_PREFIX)
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// 디스크에 실제로 적힐 때까지(fsync) 기다린다. 안 그러면 이름만 바뀌고 내용은 아직 없는 채로 전원이 나갈 수 있다.
function writeFlushed(filePath, data) {
  const fd = fs.openSync(filePath, 'w')
  try {
    fs.writeFileSync(fd, data, 'utf-8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

// 바로 가기(심볼릭 링크)면 링크가 아니라 가리키는 파일을 바꾼다. 없는 파일이면 null.
function existingTarget(filePath) {
  try {
    return fs.realpathSync(filePath)
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

function replaceFile(tempPath, target) {
  for (const delay of [...RETRY_DELAYS_MS, null]) {
    try {
      fs.renameSync(tempPath, target)
      return true
    } catch (err) {
      if (!LOCKED_CODES.has(err.code)) throw err
      if (delay !== null) sleep(delay)
    }
  }
  return false
}

// 실패하면 오류를 던지고 원래 파일과 폴더를 그대로 둔다. 끝까지 바꿔치기가 거절되면(파일이 계속 열려 있음) 저장을 포기하지 않고 바로 쓴다.
export function writeFileWhole(filePath, data) {
  const existing = existingTarget(filePath)
  if (existing) fs.accessSync(existing, fs.constants.W_OK) // 읽기 전용이면 기다리지 않고 바로 알린다
  const target = existing ?? filePath
  const tempPath = path.join(path.dirname(target), `${TEMP_PREFIX}${process.pid}.tmp`)
  try {
    writeFlushed(tempPath, data)
    if (!replaceFile(tempPath, target)) writeFlushed(target, data)
  } finally {
    fs.rmSync(tempPath, { force: true })
  }
}
