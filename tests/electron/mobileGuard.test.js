// Copyright (c) dendr000. MIT License.
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  READ_CHANNELS,
  checkBearer,
  createFailureLimiter,
  isPrivateAddress,
  newToken,
  resolveReadArgs,
  safeWorkspacePath,
} from '../../electron/mobileGuard.js'

describe('isPrivateAddress', () => {
  it.each([
    ['127.0.0.1', true],
    ['::1', true],
    ['::ffff:127.0.0.1', true],
    ['10.0.0.5', true],
    ['192.168.0.10', true],
    ['::ffff:192.168.1.2', true],
    ['172.16.0.1', true],
    ['172.31.255.255', true],
    ['100.64.0.1', true],
    ['100.127.255.255', true],
    ['fe80::1', true],
    ['fd12:3456::1', true],
  ])('%s 는 사설 %s', (addr, expected) => expect(isPrivateAddress(addr)).toBe(expected))

  it.each([
    ['172.15.0.1'],
    ['172.32.0.1'],
    ['100.63.255.255'],
    ['100.128.0.1'],
    ['8.8.8.8'],
    ['203.0.113.9'],
    ['192.169.0.1'],
    ['11.0.0.1'],
    ['2001:db8::1'],
    [''],
    [undefined],
    ['not-an-ip'],
    ['10.0.0.256'],
  ])('%s 는 사설이 아니다', (addr) => expect(isPrivateAddress(addr)).toBe(false))
})

describe('토큰', () => {
  it('새 토큰은 48자 16진수이고 매번 다르다', () => {
    const a = newToken()
    expect(a).toMatch(/^[0-9a-f]{48}$/)
    expect(newToken()).not.toBe(a)
  })

  it('Bearer 토큰이 같을 때만 통과한다', () => {
    const t = 'abc123'
    expect(checkBearer(`Bearer ${t}`, t)).toBe(true)
    expect(checkBearer('Bearer abc124', t)).toBe(false)
    expect(checkBearer('Bearer abc12', t)).toBe(false)
    expect(checkBearer(t, t)).toBe(false)
    expect(checkBearer('', t)).toBe(false)
    expect(checkBearer(undefined, t)).toBe(false)
  })

  it('서버 토큰이 비어 있으면 아무것도 통과하지 않는다', () => {
    expect(checkBearer('Bearer ', '')).toBe(false)
    expect(checkBearer('Bearer x', '')).toBe(false)
    expect(checkBearer('Bearer x', undefined)).toBe(false)
  })
})

describe('createFailureLimiter', () => {
  it('한 주소에서 1분에 20번 틀리면 그 뒤는 거부하고, 1분이 지나면 풀린다', () => {
    let now = 1000
    const limiter = createFailureLimiter({ max: 20, windowMs: 60_000, now: () => now })
    for (let i = 0; i < 20; i += 1) {
      expect(limiter.blocked('1.1.1.1')).toBe(false)
      limiter.fail('1.1.1.1')
    }
    expect(limiter.blocked('1.1.1.1')).toBe(true)
    expect(limiter.blocked('2.2.2.2')).toBe(false)
    now += 60_001
    expect(limiter.blocked('1.1.1.1')).toBe(false)
  })

  it('성공하면 그 주소의 실패 기록을 지운다', () => {
    const limiter = createFailureLimiter({ max: 2, windowMs: 60_000, now: () => 0 })
    limiter.fail('a')
    limiter.fail('a')
    expect(limiter.blocked('a')).toBe(true)
    limiter.reset('a')
    expect(limiter.blocked('a')).toBe(false)
  })
})

describe('safeWorkspacePath', () => {
  const ws = path.resolve('/work/space')
  const p = (...s) => path.join(ws, ...s)

  it('작업 폴더 안의 경로는 통과한다', () => {
    expect(safeWorkspacePath(ws, p('강의', '문서.md'))).toBe(p('강의', '문서.md'))
    expect(safeWorkspacePath(ws, ws)).toBe(ws)
  })

  it('작업 폴더 밖·이탈 시도는 null 이다', () => {
    expect(safeWorkspacePath(ws, path.resolve('/etc/passwd'))).toBeNull()
    expect(safeWorkspacePath(ws, `${ws}/../secret.txt`)).toBeNull()
    expect(safeWorkspacePath(ws, `${ws}-other/문서.md`)).toBeNull()
    expect(safeWorkspacePath(ws, p('..', 'x.md'))).toBeNull()
  })

  it.runIf(path.sep === '\\')('다른 드라이브의 경로도 거부한다(윈도)', () => {
    expect(safeWorkspacePath('C:\\work\\space', 'D:\\other\\a.md')).toBeNull()
    expect(safeWorkspacePath('C:\\work\\space', '\\\\server\\share\\a.md')).toBeNull()
  })

  it('이력 폴더와 점으로 시작하는 폴더(.git 등)는 막고, .wikidesk- 폴더(틀·자료 등)는 연다', () => {
    expect(safeWorkspacePath(ws, p('.wikidesk-history', '강의', '문서.md', 'x.md'))).toBeNull()
    expect(safeWorkspacePath(ws, p('.git', 'config'))).toBeNull()
    expect(safeWorkspacePath(ws, p('강의', '.env'))).toBeNull()
    expect(safeWorkspacePath(ws, p('.wikidesk-templates', '틀.md'))).toBe(p('.wikidesk-templates', '틀.md'))
  })

  it('문자열이 아니거나 비어 있으면 null 이다', () => {
    expect(safeWorkspacePath(ws, '')).toBeNull()
    expect(safeWorkspacePath(ws, undefined)).toBeNull()
    expect(safeWorkspacePath(ws, 42)).toBeNull()
    expect(safeWorkspacePath('', p('a.md'))).toBeNull()
    expect(safeWorkspacePath(ws, `${p('a.md')}\0.png`)).toBeNull()
  })
})

describe('resolveReadArgs', () => {
  const ws = path.resolve('/work/space')
  const doc = path.join(ws, '강의', '문서.md')

  it('허용 채널 목록에 쓰기 채널이 하나도 없다', () => {
    for (const bad of ['file:write', 'file:create', 'file:delete', 'file:rename', 'file:move', 'dir:create', 'history:list', 'history:read', 'history:snapshotNow',
      'categories:ensure', 'data:ensure', 'snippets:ensure', 'templates:ensure', 'images:import', 'images:rename', 'images:importData', 'dict:update',
      'autocategory:write', 'defaulttemplate:write', 'folderscaffold:write', 'workspace:choose', 'window:refocus']) {
      expect(READ_CHANNELS.has(bad)).toBe(false)
      expect(resolveReadArgs(bad, [], ws)).toBeNull()
    }
  })

  it('작업 폴더를 받는 채널은 보낸 값과 상관없이 서버의 작업 폴더로 바꿔 넣는다', () => {
    expect(resolveReadArgs('workspace:scan', ['/etc'], ws)).toEqual([ws])
    expect(resolveReadArgs('images:scan', [], ws)).toEqual([ws])
    expect(resolveReadArgs('dict:read', ['C:/아무데나'], ws)).toEqual([ws])
  })

  it('작업 폴더가 없으면 채널을 열지 않는다', () => {
    expect(resolveReadArgs('workspace:scan', [], '')).toBeNull()
    expect(resolveReadArgs('file:read', [doc], null)).toBeNull()
  })

  it('file:read 는 작업 폴더 안 문서만 허용한다', () => {
    expect(resolveReadArgs('file:read', [doc], ws)).toEqual([doc])
    expect(resolveReadArgs('file:read', [path.resolve('/etc/passwd')], ws)).toBeNull()
    expect(resolveReadArgs('file:read', [], ws)).toBeNull()
  })

  it('files:readMany 는 모든 경로가 안전해야 하고 개수에 상한이 있다', () => {
    expect(resolveReadArgs('files:readMany', [[doc, doc]], ws)).toEqual([[doc, doc]])
    expect(resolveReadArgs('files:readMany', [[doc, path.resolve('/etc/passwd')]], ws)).toBeNull()
    expect(resolveReadArgs('files:readMany', ['문자열'], ws)).toBeNull()
    expect(resolveReadArgs('files:readMany', [Array(5001).fill(doc)], ws)).toBeNull()
    expect(resolveReadArgs('files:readMany', [[]], ws)).toEqual([[]])
  })

  it('폴더·옵션 인자가 있는 채널은 폴더가 안전해야 한다', () => {
    const dir = path.join(ws, '강의')
    expect(resolveReadArgs('autocategory:read', ['x', dir, true], ws)).toEqual([ws, dir, true])
    expect(resolveReadArgs('autocategory:read', ['x', path.resolve('/etc'), true], ws)).toBeNull()
    expect(resolveReadArgs('defaulttemplate:read', ['x', dir, false], ws)).toEqual([ws, dir, false])
  })

  it('settings:get 과 workspace:getLast 는 인자 없이 허용한다', () => {
    expect(resolveReadArgs('settings:get', ['아무거나'], ws)).toEqual([])
    expect(resolveReadArgs('workspace:getLast', ['아무거나'], ws)).toEqual([])
  })
})
