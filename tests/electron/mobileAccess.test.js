// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMobileAccess, isVirtualInterface, normalizePort } from '../../electron/mobileAccess.js'

// 켜기/끄기·포트·토큰 관리(설정 창이 부르는 쪽). 임시 폴더와 임의 포트만 쓴다.
let tmp
let config
let access

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
}

function make(extra = {}) {
  access = createMobileAccess({
    loadConfig: () => config,
    saveConfig: (next) => {
      config = next
    },
    handlers: new Map([['settings:get', () => ({ ok: true })]]),
    getWorkspace: () => tmp,
    distDir: path.join(tmp, 'dist'),
    host: '127.0.0.1',
    networkInterfaces: () => ({
      Wi: [
        { family: 'IPv4', address: '192.168.0.10', internal: false },
        { family: 'IPv6', address: 'fe80::1', internal: false },
      ],
      Loop: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
      Lan2: [{ family: 'IPv4', address: '172.20.0.1', internal: false }],
      'VMware Network Adapter VMnet8': [{ family: 'IPv4', address: '192.168.2.1', internal: false }],
      Public: [{ family: 'IPv4', address: '8.8.4.4', internal: false }],
    }),
    ...extra,
  })
  return access
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-mobacc-'))
  fs.mkdirSync(path.join(tmp, 'dist'))
  fs.writeFileSync(path.join(tmp, 'dist', 'index.html'), '<html><head></head></html>')
  config = { mobilePort: await freePort() }
})

afterEach(async () => {
  await access?.stop()
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe('normalizePort', () => {
  it('1024~65535 정수만 받고 그 밖은 기본 4390', () => {
    expect(normalizePort(4400)).toBe(4400)
    expect(normalizePort('5000')).toBe(5000)
    expect(normalizePort(1024)).toBe(1024)
    expect(normalizePort(65535)).toBe(65535)
    for (const bad of [1023, 65536, 0, -1, 4400.5, 'abc', null, undefined, NaN]) expect(normalizePort(bad)).toBe(4390)
  })
})

describe('상태', () => {
  it('처음에는 꺼져 있고 접속 주소는 사설 IPv4 만 보여 준다(토큰은 상태에 없다)', () => {
    const status = make().status()
    expect(status.enabled).toBe(false)
    expect(status.running).toBe(false)
    expect(status.port).toBe(config.mobilePort)
    expect(status.addresses).toEqual([
      { ip: '192.168.0.10', name: 'Wi', url: `http://192.168.0.10:${config.mobilePort}` },
      { ip: '172.20.0.1', name: 'Lan2', url: `http://172.20.0.1:${config.mobilePort}` },
    ])
    expect(JSON.stringify(status)).not.toMatch(/token/i)
  })
})

describe('가상 어댑터', () => {
  it('이름으로 가상 어댑터를 알아본다', () => {
    for (const name of ['VMware Network Adapter VMnet1', 'vEthernet (WSL)', 'VirtualBox Host-Only', 'docker0', 'Bluetooth 네트워크']) expect(isVirtualInterface(name)).toBe(true)
    for (const name of ['Wi-Fi', 'Ethernet', '이더넷', 'Tailscale', '', undefined]) expect(isVirtualInterface(name)).toBe(false)
  })

  it('가상 어댑터 주소는 목록에서 빼되, 진짜 주소가 하나도 없으면 가상 주소라도 보여 준다', () => {
    const only = make({ networkInterfaces: () => ({ 'VMware Network Adapter VMnet1': [{ family: 'IPv4', address: '192.168.252.1', internal: false }] }) })
    expect(only.status().addresses.map((a) => a.ip)).toEqual(['192.168.252.1'])
    const mixed = make({ networkInterfaces: () => ({ 'VMware Network Adapter VMnet1': [{ family: 'IPv4', address: '192.168.252.1', internal: false }], 'Wi-Fi': [{ family: 'IPv4', address: '172.30.1.93', internal: false }] }) })
    expect(mixed.status().addresses.map((a) => a.ip)).toEqual(['172.30.1.93'])
  })
})

describe('켜고 끄기', () => {
  it('켜면 설정에 저장되고 서버가 듣는다, 끄면 닫힌다', async () => {
    make()
    const on = await access.setEnabled(true)
    expect(on).toMatchObject({ enabled: true, running: true, error: '' })
    expect(config.mobileEnabled).toBe(true)
    expect((await fetch(`http://127.0.0.1:${config.mobilePort}/`)).status).toBe(200)
    const off = await access.setEnabled(false)
    expect(off).toMatchObject({ enabled: false, running: false })
    expect(config.mobileEnabled).toBe(false)
    await expect(fetch(`http://127.0.0.1:${config.mobilePort}/`)).rejects.toThrow()
  })

  it('앱을 켤 때 설정이 켜짐이면 startIfEnabled 로 서버를 켠다, 꺼짐이면 켜지 않는다', async () => {
    make()
    await access.startIfEnabled()
    expect(access.status().running).toBe(false)
    config.mobileEnabled = true
    await access.startIfEnabled()
    expect(access.status().running).toBe(true)
  })

  it('포트가 이미 쓰이면 켜지지 않고 한국어 안내를 돌려주되 설정은 켜짐으로 남지 않는다', async () => {
    const blocker = net.createServer()
    await new Promise((r) => blocker.listen(config.mobilePort, '127.0.0.1', r))
    make()
    const status = await access.setEnabled(true)
    blocker.close()
    expect(status.running).toBe(false)
    expect(status.error).toContain('포트')
    expect(config.mobileEnabled).toBe(false)
  })

  it('켜 둔 채 포트를 바꾸면 새 포트로 다시 듣는다', async () => {
    make()
    await access.setEnabled(true)
    const next = await freePort()
    const status = await access.setPort(next)
    expect(status).toMatchObject({ running: true, port: next })
    expect(config.mobilePort).toBe(next)
    expect((await fetch(`http://127.0.0.1:${next}/`)).status).toBe(200)
  })

  it('이상한 포트는 거부하고 설정을 바꾸지 않는다', async () => {
    make()
    const before = config.mobilePort
    await expect(access.setPort(80)).rejects.toThrow()
    await expect(access.setPort('abc')).rejects.toThrow()
    expect(config.mobilePort).toBe(before)
  })
})

describe('토큰', () => {
  it('처음 필요할 때 만들어 저장하고 그다음부터는 같은 값을 준다', () => {
    make()
    const first = access.getToken()
    expect(first).toMatch(/^[0-9a-f]{48}$/)
    expect(config.mobileToken).toBe(first)
    expect(access.getToken()).toBe(first)
  })

  it('새로 만들면 값이 바뀌고, 켜져 있어도 서버를 다시 켜지 않고 새 토큰으로 바뀐다', async () => {
    make()
    await access.setEnabled(true)
    const old = access.getToken()
    const next = access.newToken()
    expect(next).not.toBe(old)
    expect(config.mobileToken).toBe(next)
    const call = (t) => fetch(`http://127.0.0.1:${config.mobilePort}/api/settings:get`, { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: '{}' })
    expect((await call(old)).status).toBe(401)
    expect((await call(next)).status).toBe(200)
  })
})
