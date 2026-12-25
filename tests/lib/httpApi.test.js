// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../../src/lib/httpApi.js'

function fakeServer(handler) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const channel = decodeURIComponent(url.split('/api/')[1])
    const body = JSON.parse(init.body)
    calls.push({ channel, args: body.args, auth: init.headers.Authorization })
    const out = await handler(channel, body.args)
    return { status: out.status ?? 200, ok: (out.status ?? 200) < 400, json: async () => ({ result: out.result ?? null }) }
  }
  return { fetchImpl, calls }
}

describe('읽기', () => {
  it('채널 이름으로 보내고 토큰을 Bearer 로 붙인다', async () => {
    const { fetchImpl, calls } = fakeServer(() => ({ result: ['a'] }))
    const api = createHttpApi({ fetchImpl, getToken: () => 'T0K' })
    expect(await api.scanCategories('/w')).toEqual(['a'])
    expect(calls[0]).toEqual({ channel: 'categories:scan', args: ['/w'], auth: 'Bearer T0K' })
  })

  it('작업 폴더를 훑으면 모든 문서를 한 번에 미리 받아 두고, readFile 은 그것을 쓴다', async () => {
    const tree = [{ type: 'dir', path: '/w/d', children: [{ type: 'file', path: '/w/d/a.md' }] }, { type: 'file', path: '/w/b.md' }]
    const { fetchImpl, calls } = fakeServer((ch, args) => (ch === 'workspace:scan' ? { result: tree } : { result: args[0].map((p) => `글:${p}`) }))
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    await api.scanWorkspace('/w')
    expect(await api.readFile('/w/d/a.md')).toBe('글:/w/d/a.md')
    expect(await api.readFile('/w/b.md')).toBe('글:/w/b.md')
    expect(calls.map((c) => c.channel)).toEqual(['workspace:scan', 'files:readMany'])
  })

  it('미리 받은 것에 없는 문서는 하나씩 받는다, 미리 받기가 실패해도 마찬가지다', async () => {
    const { fetchImpl, calls } = fakeServer((ch, args) => {
      if (ch === 'workspace:scan') return { result: [{ type: 'file', path: '/w/a.md' }] }
      if (ch === 'files:readMany') return { status: 500 }
      return { result: `단건:${args[0]}` }
    })
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    await api.scanWorkspace('/w')
    expect(await api.readFile('/w/a.md')).toBe('단건:/w/a.md')
    expect(calls.some((c) => c.channel === 'file:read')).toBe(true)
  })

  it('문서가 많으면 400개씩 나눠 받는다', async () => {
    const tree = Array.from({ length: 900 }, (_, i) => ({ type: 'file', path: `/w/${i}.md` }))
    const { fetchImpl, calls } = fakeServer((ch, args) => (ch === 'workspace:scan' ? { result: tree } : { result: args[0].map(() => 'x') }))
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    await api.scanWorkspace('/w')
    await api.readFile('/w/0.md')
    const many = calls.filter((c) => c.channel === 'files:readMany')
    expect(many.map((c) => c.args[0].length)).toEqual([400, 400, 100])
  })

  it('다시 훑으면 이전에 받아 둔 글은 버린다(PC 에서 고친 글이 반영된다)', async () => {
    let version = 1
    const { fetchImpl } = fakeServer((ch, args) => (ch === 'workspace:scan' ? { result: [{ type: 'file', path: '/w/a.md' }] } : { result: args[0].map(() => `v${version}`) }))
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    await api.scanWorkspace('/w')
    expect(await api.readFile('/w/a.md')).toBe('v1')
    version = 2
    await api.scanWorkspace('/w')
    expect(await api.readFile('/w/a.md')).toBe('v2')
  })
})

describe('오류와 거절', () => {
  it('401 이면 onUnauthorized 를 부르고 오류를 던진다', async () => {
    let called = 0
    const { fetchImpl } = fakeServer(() => ({ status: 401 }))
    const api = createHttpApi({ fetchImpl, getToken: () => 'x', onUnauthorized: () => { called += 1 } })
    await expect(api.getSettings()).rejects.toThrow('토큰')
    expect(called).toBe(1)
  })

  it('그 밖의 오류 상태는 상태 번호가 든 오류를 던진다', async () => {
    const { fetchImpl } = fakeServer(() => ({ status: 429 }))
    const api = createHttpApi({ fetchImpl, getToken: () => 'x' })
    await expect(api.getSettings()).rejects.toThrow('429')
  })

  it('쓰기·삭제·이름 바꾸기 같은 것은 서버에 요청하지 않고 거절한다', async () => {
    const { fetchImpl, calls } = fakeServer(() => ({ result: 'x' }))
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    for (const name of ['writeFile', 'createFile', 'deleteFile', 'renameFile', 'moveFile', 'createFolder', 'updateDict', 'importImageData', 'getMobileToken', 'setMobileEnabled']) {
      await expect(api[name]('/w/a.md', 'x')).rejects.toThrow('읽을 수만')
    }
    expect(calls).toHaveLength(0)
  })

  it('이력·감시·창 같은 것은 서버에 요청하지 않고 빈 값으로 답한다', async () => {
    const { fetchImpl, calls } = fakeServer(() => ({ result: 'x' }))
    const api = createHttpApi({ fetchImpl, getToken: () => 't' })
    expect(await api.listDocHistory('/w/a.md')).toEqual([])
    expect(await api.readDocHistory('/w/a.md', 'id')).toBeNull()
    expect(await api.readFolderScaffold('/w')).toEqual([])
    await api.watchWorkspace('/w')
    expect(typeof api.onWatchEvent(() => {})).toBe('function')
    expect(calls).toHaveLength(0)
  })
})

describe('앱 창 api 와 이름이 같다', () => {
  it('preload.cjs 가 내놓는 이름을 모두 갖추고 있다(빠지면 폰에서 화면이 멎는다)', () => {
    const preload = readFileSync(new URL('../../electron/preload.cjs', import.meta.url), 'utf8')
    const names = [...preload.matchAll(/^ {2}([A-Za-z]+): /gm)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(40)
    const api = createHttpApi({ fetchImpl: async () => ({}), getToken: () => 't' })
    expect(names.filter((n) => typeof api[n] !== 'function')).toEqual([])
  })
})
