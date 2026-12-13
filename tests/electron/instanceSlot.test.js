// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claimSlot, isProcessAlive, ownsSharedServices, releaseSlot, sessionDirFor, workspaceKeyFor } from '../../electron/instanceSlot.js'

let base
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-slot-'))
})
afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true })
})

const alive = (...pids) => (pid) => pids.includes(pid)

describe('자리 번호', () => {
  it('처음은 1번, 같이 켜진 다음은 2번, 3번 순서로 받는다', () => {
    const a = claimSlot(base, { pid: 101, isAlive: alive(101, 102, 103) })
    const b = claimSlot(base, { pid: 102, isAlive: alive(101, 102, 103) })
    const c = claimSlot(base, { pid: 103, isAlive: alive(101, 102, 103) })
    expect([a.slot, b.slot, c.slot]).toEqual([1, 2, 3])
  })

  it('죽은 프로세스가 잡고 있던 자리는 가져오고, 살아 있는 자리는 건너뛴다', () => {
    claimSlot(base, { pid: 101, isAlive: alive(101) })
    claimSlot(base, { pid: 102, isAlive: alive(101, 102) })
    // 1번(101)은 죽었고 2번(102)은 살아 있다.
    const next = claimSlot(base, { pid: 200, isAlive: alive(102, 200) })
    expect(next.slot).toBe(1)
    expect(fs.readFileSync(next.lock, 'utf8')).toBe('200')
  })

  it('끄면 자리를 놓고, 남의 잠금은 지우지 않는다', () => {
    const a = claimSlot(base, { pid: 101, isAlive: alive(101) })
    releaseSlot(a.lock, 999)
    expect(fs.existsSync(a.lock)).toBe(true)
    releaseSlot(a.lock, 101)
    expect(fs.existsSync(a.lock)).toBe(false)
    expect(() => releaseSlot(a.lock, 101)).not.toThrow()
    expect(() => releaseSlot('', 101)).not.toThrow()
  })

  it('잠금 파일이 깨져 있어도(숫자 아님) 죽은 것으로 보고 가져온다', () => {
    fs.mkdirSync(path.join(base, 'instances'))
    fs.writeFileSync(path.join(base, 'instances', 'slot-1.lock'), 'abc')
    expect(claimSlot(base, { pid: 5, isAlive: alive(5) }).slot).toBe(1)
  })

  it('자리가 다 차면 0 을 돌려 기본 동작으로 가게 한다', () => {
    for (let i = 1; i <= 3; i++) claimSlot(base, { pid: 100 + i, isAlive: alive(101, 102, 103), maxSlots: 3 })
    expect(claimSlot(base, { pid: 999, isAlive: alive(101, 102, 103, 999), maxSlots: 3 })).toEqual({ slot: 0, lock: '' })
  })
})

describe('자리별 설정', () => {
  it('1번과 자리를 못 얻은 경우는 기본 저장소·예전 키·폰 서버를 맡고, 2번 이후는 따로 둔다', () => {
    expect(sessionDirFor(base, 1)).toBeNull()
    expect(sessionDirFor(base, 0)).toBeNull()
    expect(sessionDirFor(base, 2)).toBe(path.join(base, 'instances', 'slot-2'))
    expect(workspaceKeyFor(1)).toBe('lastWorkspace')
    expect(workspaceKeyFor(0)).toBe('lastWorkspace')
    expect(workspaceKeyFor(3)).toBe('lastWorkspace_slot3')
    expect(ownsSharedServices(1)).toBe(true)
    expect(ownsSharedServices(0)).toBe(true)
    expect(ownsSharedServices(2)).toBe(false)
  })

  it('프로세스 생존 확인: 있는 프로세스·권한 없음은 살아 있고, 없는 프로세스·이상한 값은 아니다', () => {
    expect(isProcessAlive(process.pid)).toBe(true)
    expect(isProcessAlive(0)).toBe(false)
    expect(isProcessAlive(-1)).toBe(false)
    expect(isProcessAlive(1.5)).toBe(false)
    expect(isProcessAlive(7, () => { throw Object.assign(new Error('x'), { code: 'ESRCH' }) })).toBe(false)
    expect(isProcessAlive(7, () => { throw Object.assign(new Error('x'), { code: 'EPERM' }) })).toBe(true)
  })
})

describe('main 연결', () => {
  const main = fs.readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf8')
  it('준비 전에 자리를 받아 저장소 위치를 정하고, 폰 서버는 1번만 켜고, 마지막 작업 폴더는 자리별 키를 쓴다', () => {
    expect(main).toContain("app.setPath('sessionData', slotSessionDir)")
    expect(main).toContain('if (ownsSharedServices(instanceSlot.slot)) void mobileAccess.startIfEnabled()')
    expect(main).toContain('[lastWorkspaceKey]: chosen')
    expect(main).toContain('config[lastWorkspaceKey] ?? config.lastWorkspace')
    expect(main.indexOf('claimSlot(app.getPath')).toBeLessThan(main.indexOf('app.whenReady()'))
  })
})
