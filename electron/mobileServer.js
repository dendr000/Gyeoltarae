// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { READ_CHANNELS, checkBearer, createFailureLimiter, isPrivateAddress, resolveReadArgs } from './mobileGuard.js'

// 폰 읽기 전용 접속용 작은 웹 서버. 화면 파일(dist)은 토큰 없이, 데이터(/api/<채널>)는 토큰을 요구한다.
// 안전 규칙(사설 주소·토큰·허용 채널·경로 검사)은 mobileGuard.js. 앱 창과 같은 핸들러(main.js 의 ipcMain 핸들러)를 불러 쓰므로 읽기 기능이 한 벌이다.
// 오류 응답에는 경로·비밀·오류 내용을 싣지 않는다.
const MAX_BODY_BYTES = 1_000_000
const MOBILE_FLAG = '<script>window.__GYEOL_MOBILE__=true</script>'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.map': 'application/json',
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk) => {
      size += chunk.length
      if (tooLarge) return // 남은 본문은 버리고 읽기만 한다(연결을 끊으면 413 응답이 폰에 닿지 않는다)
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('too large'), { status: 413 }))
      try {
        resolve(chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf-8')) : {})
      } catch {
        reject(Object.assign(new Error('bad json'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers })
  res.end(body)
}

const sendJson = (res, status, value) => send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' })

// distDir 안의 파일 경로(없거나 밖이면 null). 주소는 디코딩한 뒤 정리해서 폴더 밖으로 못 나가게 한다.
function staticFile(distDir, urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const root = path.resolve(distDir)
  const full = path.resolve(root, `.${decoded === '/' ? '/index.html' : decoded}`)
  const rel = path.relative(root, full)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return fs.existsSync(full) && fs.statSync(full).isFile() ? full : null
}

// token 은 문자열이거나, 부를 때마다 지금 토큰을 돌려주는 함수다(토큰을 새로 만들어도 서버를 다시 켜지 않아도 되게).
export function createMobileServer({ getWorkspace, handlers, token, distDir, addressOf = (req) => req.socket.remoteAddress }) {
  const limiter = createFailureLimiter()
  const currentToken = () => (typeof token === 'function' ? token() : token)

  async function handleApi(req, res, address, channel) {
    if (req.method !== 'POST') return send(res, 405, '')
    if (limiter.blocked(address)) return send(res, 429, '')
    if (!checkBearer(req.headers.authorization, currentToken())) {
      limiter.fail(address)
      return send(res, 401, '')
    }
    limiter.reset(address)
    const handler = handlers.get(channel)
    if (!handler || !READ_CHANNELS.has(channel)) return send(res, 404, '')
    let body
    try {
      body = await readBody(req)
    } catch (err) {
      return send(res, err.status ?? 400, '')
    }
    const args = resolveReadArgs(channel, body?.args, getWorkspace())
    if (args === null) return send(res, 403, '')
    try {
      const result = await handler({}, ...args)
      return sendJson(res, 200, { result: result ?? null })
    } catch {
      return send(res, 500, '')
    }
  }

  function handleStatic(req, res, urlPath) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '')
    const file = staticFile(distDir, urlPath)
    if (!file) return send(res, 404, '')
    const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
    if (path.basename(file) === 'index.html' && path.dirname(path.resolve(file)) === path.resolve(distDir)) {
      const html = fs.readFileSync(file, 'utf-8').replace('</head>', `${MOBILE_FLAG}</head>`)
      return send(res, 200, req.method === 'HEAD' ? '' : html, { 'Content-Type': type })
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(file).pipe(res)
  }

  const server = http.createServer((req, res) => {
    const address = addressOf(req) ?? ''
    if (!isPrivateAddress(address)) return send(res, 403, '')
    const urlPath = (req.url ?? '/').split('?')[0]
    const apiMatch = /^\/api\/([A-Za-z:]+)$/.exec(urlPath)
    if (apiMatch) {
      handleApi(req, res, address, apiMatch[1]).catch(() => send(res, 500, ''))
      return
    }
    if (urlPath.startsWith('/api/')) return send(res, 404, '')
    handleStatic(req, res, urlPath)
  })

  return {
    // 듣기 시작. 실제 포트 번호를 돌려준다(0 이면 빈 포트).
    listen: (port, host = '0.0.0.0') =>
      new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => {
          server.off('error', reject)
          resolve(server.address().port)
        })
      }),
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) return resolve()
        server.close(() => resolve())
        server.closeAllConnections?.()
      }),
  }
}
