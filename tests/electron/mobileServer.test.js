// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMobileServer } from '../../electron/mobileServer.js'
import { freePort } from '../helpers/freePort.js'

// 임시 작업 폴더·임의 포트로 서버를 띄워 시험한다(실제 작업 폴더·실제 토큰은 쓰지 않는다).
// 주의: 이 시험은 PC 안(127.0.0.1)에서 하므로 방화벽·같은 와이파이는 확인하지 못한다.
const TOKEN = 'test-token-0123456789'
let tmp
let dist
let ws
let server
let base
let calls

function handlersFor() {
  calls = []
  const record = (name, value) => (_event, ...args) => {
    calls.push([name, args])
    return value(...args)
  }
  return new Map([
    ['file:read', record('file:read', (p) => fs.readFileSync(p, 'utf-8'))],
    ['workspace:scan', record('workspace:scan', (w) => fs.readdirSync(w).filter((n) => !n.startsWith('.')))],
    ['files:readMany', record('files:readMany', (list) => list.map((p) => fs.readFileSync(p, 'utf-8')))],
    ['settings:get', record('settings:get', () => ({ restoreTabs: true }))],
    ['file:write', record('file:write', () => 'WROTE')],
    ['file:delete', record('file:delete', () => 'DELETED')],
    ['boom:read', record('boom:read', () => { throw new Error('비밀 경로 C:/secret') })],
  ])
}

async function start(options = {}) {
  server = createMobileServer({ getWorkspace: () => ws, handlers: handlersFor(), token: TOKEN, distDir: dist, ...options })
  const port = await server.listen(await freePort(), '127.0.0.1')
  base = `http://127.0.0.1:${port}`
}

const api = (channel, args, token = TOKEN) =>
  fetch(`${base}/api/${channel}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ args }),
  })

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-mobile-'))
  dist = path.join(tmp, 'dist')
  ws = path.join(tmp, 'work')
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
  fs.mkdirSync(path.join(ws, '강의'), { recursive: true })
  fs.mkdirSync(path.join(ws, '.wikidesk-history', 'x'), { recursive: true })
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><head><title>t</title></head><body>앱</body></html>')
  fs.writeFileSync(path.join(dist, 'assets', 'a.js'), 'console.log(1)')
  fs.writeFileSync(path.join(tmp, 'secret.txt'), '비밀')
  fs.writeFileSync(path.join(ws, '강의', '문서.md'), '문서 본문')
  fs.writeFileSync(path.join(ws, '.wikidesk-history', 'x', 'old.md'), '옛 글')
})

afterEach(async () => {
  await server?.close()
  server = null
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe('읽기', () => {
  it('토큰이 맞으면 문서를 읽는다', async () => {
    await start()
    const res = await api('file:read', [path.join(ws, '강의', '문서.md')])
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: '문서 본문' })
  })

  it('작업 폴더 인자는 폰이 보낸 값과 상관없이 서버의 작업 폴더로 바뀐다', async () => {
    await start()
    const res = await api('workspace:scan', [tmp])
    expect(await res.json()).toEqual({ result: ['강의'] })
    expect(calls[0][1][0]).toBe(ws)
  })

  it('여러 문서를 한꺼번에 읽는다', async () => {
    await start()
    const doc = path.join(ws, '강의', '문서.md')
    expect(await (await api('files:readMany', [[doc, doc]])).json()).toEqual({ result: ['문서 본문', '문서 본문'] })
  })

  it('값이 없는 결과도 null 로 돌려준다', async () => {
    await start({ handlers: new Map([['settings:get', () => undefined]]) })
    expect(await (await api('settings:get', [])).json()).toEqual({ result: null })
  })
})

describe('거부', () => {
  it('토큰이 없으면 401 이고 핸들러를 부르지 않는다', async () => {
    await start()
    const res = await api('file:read', [path.join(ws, '강의', '문서.md')], null)
    expect(res.status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  it('토큰이 틀리면 401 이다', async () => {
    await start()
    expect((await api('settings:get', [], 'wrong')).status).toBe(401)
    expect((await api('settings:get', [], TOKEN.slice(0, -1))).status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  it('사설 주소가 아닌 곳에서 온 요청은 토큰이 맞아도 403 이다', async () => {
    await start({ addressOf: () => '8.8.8.8' })
    expect((await api('settings:get', [])).status).toBe(403)
    const page = await fetch(`${base}/`)
    expect(page.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('허용 목록에 없는 채널(쓰기·삭제)은 404 이고 핸들러를 부르지 않는다', async () => {
    await start()
    for (const ch of ['file:write', 'file:delete', 'history:list', 'window:refocus', '__proto__', 'constructor']) {
      expect((await api(ch, [path.join(ws, 'a.md'), 'x'])).status).toBe(404)
    }
    expect(calls).toHaveLength(0)
  })

  it('작업 폴더 밖 경로와 이력 폴더는 403 이고 읽지 않는다', async () => {
    await start()
    expect((await api('file:read', [path.join(tmp, 'secret.txt')])).status).toBe(403)
    expect((await api('file:read', [path.join(ws, '..', 'secret.txt')])).status).toBe(403)
    expect((await api('file:read', [path.join(ws, '.wikidesk-history', 'x', 'old.md')])).status).toBe(403)
    expect((await api('files:readMany', [[path.join(ws, '강의', '문서.md'), path.join(tmp, 'secret.txt')]])).status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('틀린 토큰이 20번 넘으면 맞는 토큰도 잠시 429 이다', async () => {
    await start()
    for (let i = 0; i < 20; i += 1) await api('settings:get', [], 'wrong')
    expect((await api('settings:get', [])).status).toBe(429)
  })

  it('API 는 POST 만 받는다(GET 은 405)', async () => {
    await start()
    const res = await fetch(`${base}/api/settings:get`, { headers: { Authorization: `Bearer ${TOKEN}` } })
    expect(res.status).toBe(405)
  })

  it('본문이 너무 크면 413 이다', async () => {
    await start()
    const res = await fetch(`${base}/api/files:readMany`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ args: ['x'.repeat(2_000_000)] }),
    })
    expect(res.status).toBe(413)
  })

  it('JSON 이 아닌 본문은 400 이다', async () => {
    await start()
    const res = await fetch(`${base}/api/settings:get`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: '{깨짐' })
    expect(res.status).toBe(400)
  })

  it('핸들러가 던진 오류는 500 이고 내용(경로·비밀)을 싣지 않는다', async () => {
    await start({ handlers: new Map([['file:read', () => { throw new Error('비밀 경로 C:/secret') }]]) })
    const res = await api('file:read', [path.join(ws, '강의', '문서.md')])
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).not.toContain('secret')
    expect(text).not.toContain('비밀')
  })

  it('작업 폴더가 정해지지 않았으면 데이터 요청은 거부한다', async () => {
    await start({ getWorkspace: () => null })
    expect((await api('workspace:scan', [])).status).toBe(403)
  })
})

describe('화면 파일', () => {
  it('토큰 없이 화면 파일을 받고, index.html 에는 폰 접속 표시가 들어간다', async () => {
    await start()
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(html).toContain('window.__GYEOL_MOBILE__=true')
    expect(html.indexOf('window.__GYEOL_MOBILE__')).toBeLessThan(html.indexOf('</head>'))
    const js = await fetch(`${base}/assets/a.js`)
    expect(js.status).toBe(200)
    expect(js.headers.get('content-type')).toContain('javascript')
  })

  it('화면 폴더 밖으로 나가는 주소는 404 이다', async () => {
    await start()
    for (const url of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt', '/%00']) {
      const res = await fetch(`${base}${url}`)
      expect([400, 404]).toContain(res.status)
      expect(await res.text()).not.toContain('비밀')
    }
  })

  it('없는 파일은 404 이고 index.html 이 없으면 그것도 404 이다', async () => {
    await start()
    expect((await fetch(`${base}/nope.js`)).status).toBe(404)
    fs.rmSync(path.join(dist, 'index.html'))
    expect((await fetch(`${base}/`)).status).toBe(404)
  })

  it('화면 파일에 쓰기 메서드는 405 이다', async () => {
    await start()
    expect((await fetch(`${base}/index.html`, { method: 'PUT', body: 'x' })).status).toBe(405)
  })
})

describe('켜고 끄기', () => {
  it('닫으면 접속이 안 되고, 다시 열 수 있다', async () => {
    await start()
    await server.close()
    await expect(fetch(`${base}/`)).rejects.toThrow()
    const port = await server.listen(0, '127.0.0.1')
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
  })

  it('이미 쓰는 포트면 listen 이 실패한다', async () => {
    await start()
    const port = Number(base.split(':').pop())
    const second = createMobileServer({ getWorkspace: () => ws, handlers: new Map(), token: TOKEN, distDir: dist })
    await expect(second.listen(port, '127.0.0.1')).rejects.toThrow()
  })
})
