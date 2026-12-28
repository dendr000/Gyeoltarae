// Copyright (c) dendr000. MIT License.
import crypto from 'node:crypto'
import path from 'node:path'

// 폰 읽기 전용 접속의 안전 규칙(순수 함수, tests/electron/mobileGuard.test.js). 서버(mobileServer.js)가 요청마다 이 규칙으로 검사한다.
// 폰이 보낸 값은 믿지 않는다: 연결 주소는 사설인지, 토큰은 맞는지, 채널은 읽기 전용 허용 목록에 있는지, 경로는 작업 폴더 안인지 본다.

// IPv4 문자열을 [a,b,c,d] 로. 모양이 틀리면 null.
function parseIPv4(text) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  return parts.every((n) => n <= 255) ? parts : null
}

// 사설 주소인가: 127.x(자기 자신), 10.x, 172.16~31.x, 192.168.x, 100.64~127.x(Tailscale 같은 VPN), IPv6 자기 자신·fe80::(링크 로컬)·fc00::/7(고유 로컬).
// IPv6 로 매핑된 IPv4(::ffff:1.2.3.4)는 IPv4 로 본다.
export function isPrivateAddress(address) {
  if (typeof address !== 'string' || address === '') return false
  let a = address.trim().toLowerCase().split('%')[0]
  if (a.startsWith('::ffff:')) a = a.slice(7)
  if (a === '::1') return true
  const v4 = parseIPv4(a)
  if (v4) {
    const [p, q] = v4
    return p === 127 || p === 10 || (p === 192 && q === 168) || (p === 172 && q >= 16 && q <= 31) || (p === 100 && q >= 64 && q <= 127)
  }
  if (a.includes(':')) return /^fe[89ab][0-9a-f]:/.test(a) || /^f[cd][0-9a-f]{2}:/.test(a)
  return false
}

// 새 접속 토큰: 무작위 24바이트를 16진수 48자로.
export function newToken() {
  return crypto.randomBytes(24).toString('hex')
}

// Authorization 헤더가 `Bearer <서버 토큰>` 인가(시간이 일정한 비교). 서버 토큰이 비어 있으면 항상 false.
export function checkBearer(header, token) {
  if (typeof header !== 'string' || typeof token !== 'string' || token === '') return false
  const m = /^Bearer (.+)$/.exec(header)
  if (!m) return false
  const given = Buffer.from(m[1])
  const expected = Buffer.from(token)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

// 틀린 토큰으로 자꾸 두드리는 주소를 잠시 막는다: windowMs 안에 max 번 틀리면 그 주소는 blocked.
export function createFailureLimiter({ max = 20, windowMs = 60_000, now = Date.now } = {}) {
  const failures = new Map() // 주소 -> 틀린 시각들
  function recent(address) {
    const cutoff = now() - windowMs
    const list = (failures.get(address) ?? []).filter((t) => t > cutoff)
    if (list.length > 0) failures.set(address, list)
    else failures.delete(address)
    return list
  }
  return {
    blocked: (address) => recent(address).length >= max,
    fail(address) {
      const list = recent(address)
      list.push(now())
      failures.set(address, list)
    },
    reset: (address) => failures.delete(address),
  }
}

const HISTORY_DIR = '.wikidesk-history'

// 작업 폴더 안의 경로면 정리한 절대 경로, 아니면 null. 폴더 이탈(..)과 작업 폴더 밖은 거부한다.
// 점으로 시작하는 폴더·파일은 앱이 쓰는 .wikidesk-* (틀·자료·상용구·이미지)만 열고, 이력 폴더와 .git·.env 같은 것은 거부한다.
export function safeWorkspacePath(workspacePath, target) {
  if (typeof workspacePath !== 'string' || workspacePath === '' || typeof target !== 'string' || target === '' || target.includes('\0')) return null
  const root = path.resolve(workspacePath)
  const full = path.resolve(target)
  const rel = path.relative(root, full)
  if (rel === '') return full
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  for (const segment of rel.split(path.sep)) {
    if (segment === HISTORY_DIR) return null
    if (segment.startsWith('.') && !segment.startsWith('.wikidesk-')) return null
  }
  return full
}

const MAX_READ_MANY = 5000

// 폰에 열어 주는 읽기 전용 채널(화면이 쓰는 IPC 채널 이름 그대로). 쓰기·삭제·이름 바꾸기·이력·가져오기·창 조작은 없다.
// 값은 보낸 인자를 검사해 실제로 부를 인자 목록을 돌려주는 함수(허용 못 하면 null). workspace 는 서버의 현재 작업 폴더다.
const workspaceOnly = (_args, workspace) => [workspace]
const folderAndFlag = (args, workspace) => {
  const dir = safeWorkspacePath(workspace, args[1])
  return dir ? [workspace, dir, args[2] === true] : null
}

const CHANNEL_ARGS = {
  'workspace:scan': workspaceOnly,
  'categories:scan': workspaceOnly,
  'data:scan': workspaceOnly,
  'snippets:scan': workspaceOnly,
  'snippets:readOrders': workspaceOnly,
  'templates:scan': workspaceOnly,
  'images:scan': workspaceOnly,
  'audio:read': (args, workspace) => (typeof args[1] === 'string' && args[1] !== '' ? [workspace, args[1]] : null), // 이름으로만 찾는다(경로를 받지 않음)
  'dict:read': workspaceOnly,
  'settings:get': () => [],
  'workspace:getLast': () => [],
  'file:read': (args, workspace) => {
    const file = safeWorkspacePath(workspace, args[0])
    return file ? [file] : null
  },
  'files:readMany': (args, workspace) => {
    const list = args[0]
    if (!Array.isArray(list) || list.length > MAX_READ_MANY) return null
    const safe = list.map((p) => safeWorkspacePath(workspace, p))
    return safe.every(Boolean) ? [safe] : null
  },
  'autocategory:read': folderAndFlag,
  'defaulttemplate:read': folderAndFlag,
}

export const READ_CHANNELS = new Set(Object.keys(CHANNEL_ARGS))

// 채널과 폰이 보낸 인자 -> 실제로 부를 인자 목록. 허용 목록에 없거나, 작업 폴더가 없거나, 경로가 안전하지 않으면 null.
export function resolveReadArgs(channel, args, workspace) {
  if (!Object.hasOwn(CHANNEL_ARGS, channel)) return null
  if (typeof workspace !== 'string' || workspace === '') return null
  return CHANNEL_ARGS[channel](Array.isArray(args) ? args : [], workspace)
}
