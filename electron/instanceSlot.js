// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import path from 'node:path'

// 같은 PC 에서 결타래를 여러 개 켤 때(예: 가상 데스크톱마다 하나씩) 창마다 "자리 번호"를 준다.
// 1번 자리는 지금까지와 똑같이 동작한다(기본 저장소, 폰 서버, lastWorkspace).
// 2번 이후 자리는 설정 파일(config.json)은 같이 쓰되 브라우저 저장소(폴더 접힘·글꼴·탭 같은 화면 기억)는 자리마다 따로 두고,
// 마지막으로 연 작업 폴더도 자리마다 따로 기억한다. 자리는 pid 가 적힌 잠금 파일로 구분하고, 죽은 프로세스의 잠금은 가져온다.

export function isProcessAlive(pid, kill = process.kill) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    kill(pid, 0)
    return true
  } catch (err) {
    return err?.code === 'EPERM' // 권한이 없어도 살아 있는 프로세스다
  }
}

export function claimSlot(baseDir, { pid = process.pid, isAlive = isProcessAlive, maxSlots = 20 } = {}) {
  const dir = path.join(baseDir, 'instances')
  fs.mkdirSync(dir, { recursive: true })
  for (let slot = 1; slot <= maxSlots; slot++) {
    const lock = path.join(dir, `slot-${slot}.lock`)
    try {
      fs.writeFileSync(lock, String(pid), { flag: 'wx' })
      return { slot, lock }
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err
    }
    let owner = NaN
    try {
      owner = Number.parseInt(fs.readFileSync(lock, 'utf8'), 10)
    } catch {
      continue // 읽는 사이에 지워졌다면 다음 자리로
    }
    if (owner === pid || !isAlive(owner)) {
      fs.writeFileSync(lock, String(pid))
      return { slot, lock }
    }
  }
  return { slot: 0, lock: '' } // 자리를 못 얻으면 0: 호출한 쪽이 기본 동작으로 간다
}

export function releaseSlot(lock, pid = process.pid) {
  if (!lock) return
  try {
    if (Number.parseInt(fs.readFileSync(lock, 'utf8'), 10) === pid) fs.rmSync(lock, { force: true })
  } catch {
    /* 이미 없음 */
  }
}

// 자리마다 따로 두는 브라우저 저장소 폴더(1번과 자리를 못 얻은 경우는 기본 위치를 그대로 쓴다).
export function sessionDirFor(baseDir, slot) {
  return slot >= 2 ? path.join(baseDir, 'instances', `slot-${slot}`) : null
}

// 마지막으로 연 작업 폴더를 적는 config 키. 1번은 예전 그대로 lastWorkspace.
export function workspaceKeyFor(slot) {
  return slot >= 2 ? `lastWorkspace_slot${slot}` : 'lastWorkspace'
}

// 폰 접속 서버 같은 PC 전체에서 하나만 있어야 하는 것은 1번 자리만 맡는다.
export function ownsSharedServices(slot) {
  return slot <= 1
}
