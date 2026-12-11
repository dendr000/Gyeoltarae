// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { FIREWALL_RULE_NAME, firewallCheckCommand, firewallCommand } from '../../src/lib/mobileHelp.js'

describe('방화벽 명령', () => {
  it('현재 포트가 들어가고, 개인 네트워크·받는 방향·그 포트만 허용한다', () => {
    const cmd = firewallCommand(4390)
    expect(cmd).toBe(`New-NetFirewallRule -DisplayName "${FIREWALL_RULE_NAME}" -Direction Inbound -Protocol TCP -LocalPort 4390 -Profile Private -Action Allow`)
    expect(cmd).toContain('-Profile Private')
    expect(cmd).not.toMatch(/Any|Public|Domain/)
  })

  it('문자열 포트도 숫자로 받아 쓰고, 이상한 포트는 빈 글(명령 주입 방지)', () => {
    expect(firewallCommand('4400')).toContain('-LocalPort 4400 ')
    for (const bad of ['4390; Remove-Item x', 0, 70000, -1, 1.5, 'abc', null, undefined]) expect(firewallCommand(bad)).toBe('')
  })

  it('확인 명령은 같은 규칙 이름을 쓴다', () => {
    expect(firewallCheckCommand()).toContain(FIREWALL_RULE_NAME)
  })
})
