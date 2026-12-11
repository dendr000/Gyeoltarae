// Copyright (c) dendr000. MIT License.
import { useCallback, useEffect, useState } from 'react'
import { getApi } from '../lib/api.js'
import { firewallCheckCommand, firewallCommand } from '../lib/mobileHelp.js'

// 메뉴 "설정" > "모바일 접속…" 으로 여는 창: 폰 브라우저로 문서를 읽는 내장 서버(기본 꺼짐)를 켜고 끈다. 읽기 전용이고, 주소·토큰·방화벽 안내를 보여 준다.
// 토큰은 평소엔 가려 두고 "보기"를 눌렀을 때만 화면에 나온다. 안전 규칙은 electron/mobileGuard.js.
export function MobileAccessModal({ onClose }) {
  const [status, setStatus] = useState(null)
  const [portText, setPortText] = useState('')
  const [token, setToken] = useState(null) // null 이면 가림
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const next = await getApi().getMobileStatus?.()
    setStatus(next ?? null)
    if (next) setPortText((current) => (current === '' ? String(next.port) : current))
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function run(action) {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (err) {
      setMessage(err?.message ?? '처리하지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (enabled) => run(async () => setStatus(await getApi().setMobileEnabled(enabled)))
  const applyPort = () => run(async () => {
    const next = await getApi().setMobilePort(portText)
    setStatus(next)
    setPortText(String(next.port))
  })
  const showToken = () => run(async () => setToken(await getApi().getMobileToken()))
  const newToken = () => run(async () => {
    if (!window.confirm('새 토큰을 만들면 지금 연결해 둔 폰은 다시 토큰을 입력해야 합니다. 만들까요?')) return
    setToken(await getApi().newMobileToken())
  })
  const copy = (text, what) => run(async () => {
    await navigator.clipboard.writeText(text)
    setMessage(`${what}을(를) 복사했습니다`)
  })

  const port = status?.port ?? 4390
  const command = firewallCommand(port)

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel doc-check-panel mobile-access-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>모바일 접속</h2>
          <div className="modal-header-actions">
            <button type="button" className="doc-check-close" title="닫기 (Esc)" onClick={onClose}>
              닫기
            </button>
          </div>
        </div>

        {!status ? (
          <p className="doc-check-empty">이 환경에서는 모바일 접속을 쓸 수 없습니다(앱에서만 됩니다).</p>
        ) : (
          <div className="mobile-access-body">
            <p className="doc-check-note">같은 와이파이의 폰 브라우저로 문서를 읽습니다(읽기 전용). 이 PC 에서 앱이 켜져 있는 동안에만 됩니다.</p>

            <label className="mobile-access-switch">
              <input type="checkbox" checked={status.running} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
              <span>폰 접속 켜기</span>
              <span className="mobile-access-state">{status.running ? '켜짐' : '꺼짐'}</span>
            </label>
            {status.error && (
              <p className="mobile-access-error" role="alert">
                {status.error}
              </p>
            )}

            <div className="mobile-access-row">
              <label htmlFor="mobile-port">포트</label>
              <input id="mobile-port" type="text" inputMode="numeric" value={portText} onChange={(e) => setPortText(e.target.value)} disabled={busy} />
              <button type="button" disabled={busy || portText === String(status.port)} onClick={applyPort}>
                적용
              </button>
            </div>

            <h3 className="mobile-access-heading">접속 주소</h3>
            {status.addresses.length === 0 ? (
              <p className="doc-check-note">이 PC 에서 사설 주소를 찾지 못했습니다. 와이파이나 랜선 연결을 확인하세요.</p>
            ) : (
              <ul className="mobile-access-list">
                {status.addresses.map((a) => (
                  <li key={a.ip}>
                    <code>{a.url}</code>
                    <button type="button" tabIndex={-1} onClick={() => copy(a.url, '주소')}>
                      복사
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="doc-check-note">폰 브라우저 주소창에 위 주소를 입력하고, 처음 한 번 아래 토큰을 입력합니다. 주소에는 토큰을 넣지 않습니다.</p>

            <h3 className="mobile-access-heading">토큰</h3>
            <div className="mobile-access-row">
              <code className="mobile-access-token">{token ?? '●●●●●●●●●●●●●●●●'}</code>
              {token === null ? (
                <button type="button" disabled={busy} onClick={showToken}>
                  보기
                </button>
              ) : (
                <>
                  <button type="button" tabIndex={-1} onClick={() => copy(token, '토큰')}>
                    복사
                  </button>
                  <button type="button" tabIndex={-1} onClick={() => setToken(null)}>
                    가리기
                  </button>
                </>
              )}
              <button type="button" tabIndex={-1} disabled={busy} onClick={newToken}>
                새로 만들기
              </button>
            </div>

            {message && (
              <p className="mobile-access-message" role="status">
                {message}
              </p>
            )}

            <details className="mobile-access-help">
              <summary>폰에서 연결이 안 될 때</summary>
              <ol>
                <li>PC 와 폰이 같은 와이파이인지, 폰이 모바일 데이터나 게스트 와이파이가 아닌지 확인합니다.</li>
                <li>주소가 http:// 로 시작하고 IP 와 포트가 위와 같은지 확인합니다(공유기가 PC 의 IP 를 바꿀 수 있습니다).</li>
                <li>Windows 방화벽이 막고 있을 수 있습니다. 시작 버튼을 우클릭해 "터미널(관리자)" 또는 "Windows PowerShell(관리자)"을 열고 아래 명령을 붙여 넣어 실행합니다. 이 포트로 들어오는 연결만 개인 네트워크에서 허용하는 규칙을 만듭니다.</li>
              </ol>
              {command ? (
                <div className="mobile-access-row">
                  <code className="mobile-access-command">{command}</code>
                  <button type="button" tabIndex={-1} onClick={() => copy(command, '명령')}>
                    복사
                  </button>
                </div>
              ) : (
                <p className="mobile-access-error">포트가 올바르지 않아 명령을 만들 수 없습니다.</p>
              )}
              <p className="doc-check-note">
                만들어졌는지 확인하려면 <code>{firewallCheckCommand()}</code> 를 실행합니다. 앱이 방화벽을 직접 바꾸지는 않습니다. PC 안에서 주소를 열어 보는 것은 방화벽을 거치지 않아서 폰 접속의 증거가 되지 않습니다.
              </p>
            </details>

            <details className="mobile-access-help">
              <summary>집 밖에서 쓰려면</summary>
              <p className="doc-check-note">공유기 포트 포워딩은 하지 마세요(인터넷에 노출됩니다). Tailscale 같은 개인 VPN 을 PC 와 폰에 설치해 로그인하면 같은 사설망처럼 쓸 수 있고, 그 주소(100.x.x.x)로 접속됩니다. 설치와 계정 설정은 직접 하셔야 합니다.</p>
            </details>
          </div>
        )}
      </div>
    </div>
  )
}
