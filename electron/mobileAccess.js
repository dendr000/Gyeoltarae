// Copyright (c) dendr000. MIT License.
import os from 'node:os'
import { isPrivateAddress, newToken } from './mobileGuard.js'
import { createMobileServer } from './mobileServer.js'

// 폰 읽기 전용 접속의 켜기/끄기·포트·토큰 관리(설정 창이 IPC 로 부른다). 값은 config.json 에 저장한다: mobileEnabled(기본 꺼짐), mobilePort(기본 4390), mobileToken.
// 토큰은 상태(status)에 싣지 않고 getToken 으로만 준다(설정 창에서 "보기"를 눌렀을 때만 화면에 나온다).
export const DEFAULT_PORT = 4390

// 1024~65535 정수면 그 값, 아니면 기본 포트.
export function normalizePort(value) {
  const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : DEFAULT_PORT
}

function describeListenError(err, port) {
  if (err?.code === 'EADDRINUSE') return `포트 ${port} 를 다른 프로그램이 이미 쓰고 있습니다. 다른 포트를 고르세요.`
  if (err?.code === 'EACCES') return `포트 ${port} 를 열 권한이 없습니다. 다른 포트를 고르세요.`
  return '서버를 켜지 못했습니다. 다른 포트를 골라 다시 시도하세요.'
}

const VIRTUAL_INTERFACE = /vmware|virtualbox|vbox|vethernet|hyper-v|wsl|docker|vmnet|loopback|pseudo|bluetooth/i

export function isVirtualInterface(name) {
  return VIRTUAL_INTERFACE.test(String(name ?? ''))
}

export function createMobileAccess({ loadConfig, saveConfig, handlers, getWorkspace, distDir, host = '0.0.0.0', networkInterfaces = os.networkInterfaces }) {
  let server = null
  let running = false
  let error = ''

  const patchConfig = (patch) => saveConfig({ ...loadConfig(), ...patch })

  function getToken() {
    const existing = loadConfig().mobileToken
    if (typeof existing === 'string' && existing !== '') return existing
    const created = newToken()
    patchConfig({ mobileToken: created })
    return created
  }

  // 이 PC 의 사설 IPv4 주소들(폰이 접속할 수 있는 주소 후보).
  // VMware·VirtualBox·Hyper-V·WSL·Docker 같은 가상 어댑터 주소는 폰이 닿을 수 없으므로 뺀다(진짜 주소가 하나도 없을 때만 보여 준다).
  function addresses(port) {
    const real = []
    const virtual = []
    for (const [name, list] of Object.entries(networkInterfaces())) {
      for (const item of list ?? []) {
        if (item.family === 'IPv4' && !item.internal && isPrivateAddress(item.address)) {
          ;(isVirtualInterface(name) ? virtual : real).push({ ip: item.address, name, url: `http://${item.address}:${port}` })
        }
      }
    }
    return real.length > 0 ? real : virtual
  }

  function status() {
    const port = normalizePort(loadConfig().mobilePort)
    return { enabled: loadConfig().mobileEnabled === true, running, port, addresses: addresses(port), error }
  }

  async function start() {
    if (running) return
    const port = normalizePort(loadConfig().mobilePort)
    getToken()
    server = createMobileServer({ getWorkspace, handlers, token: () => loadConfig().mobileToken, distDir })
    try {
      await server.listen(port, host)
      running = true
      error = ''
    } catch (err) {
      server = null
      running = false
      error = describeListenError(err, port)
    }
  }

  async function stop() {
    if (!server) return
    await server.close()
    server = null
    running = false
  }

  return {
    status,
    getToken,
    // 앱을 켤 때: 설정이 켜짐이면 서버를 켠다.
    async startIfEnabled() {
      if (loadConfig().mobileEnabled === true) await start()
    },
    async setEnabled(enabled) {
      if (enabled) {
        await start()
        // 켜지지 않았으면(포트 사용 중 등) 설정을 켜짐으로 남기지 않는다.
        patchConfig({ mobileEnabled: running })
      } else {
        await stop()
        error = ''
        patchConfig({ mobileEnabled: false })
      }
      return status()
    },
    async setPort(value) {
      const port = normalizePort(value)
      if (port === DEFAULT_PORT && Number(value) !== DEFAULT_PORT) throw new Error('포트는 1024 ~ 65535 사이의 숫자여야 합니다')
      patchConfig({ mobilePort: port })
      if (running) {
        await stop()
        await start()
      }
      return status()
    },
    // 새 토큰. 옛 토큰으로 연결한 폰은 다음 요청부터 거부된다(서버는 지금 토큰을 매번 읽는다).
    newToken() {
      const created = newToken()
      patchConfig({ mobileToken: created })
      return created
    },
    stop,
  }
}
