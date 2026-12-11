// Copyright (c) dendr000. MIT License.

// 모바일 접속 창의 "폰에서 연결이 안 될 때" 안내 글. 앱이 시스템 설정을 직접 바꾸지는 않는다 — 사용자가 관리자 PowerShell 에서 직접 실행할 명령을 만들어 보여 줄 뿐이다.
export const FIREWALL_RULE_NAME = '결타래 모바일 접속'

// 방화벽 허용 규칙을 만드는 명령(개인 네트워크, 받는 방향, 이 포트만). 포트는 숫자만 받는다.
export function firewallCommand(port) {
  const p = Number(port)
  if (!Number.isInteger(p) || p < 1 || p > 65535) return ''
  return `New-NetFirewallRule -DisplayName "${FIREWALL_RULE_NAME}" -Direction Inbound -Protocol TCP -LocalPort ${p} -Profile Private -Action Allow`
}

// 규칙이 만들어졌는지 확인하는 명령.
export function firewallCheckCommand() {
  return `Get-NetFirewallRule -DisplayName "${FIREWALL_RULE_NAME}"`
}
