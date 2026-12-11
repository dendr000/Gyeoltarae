// Copyright (c) dendr000. MIT License.
import { useEffect, useState } from 'react'
import { getStoredToken, isMobileMode, setStoredToken, usesHttpApi } from '../lib/mobileMode.js'

// 폰 브라우저에서 처음 접속할 때 PC 앱의 토큰을 한 번 입력받는 문. 맞으면 이 기기 브라우저에 저장해 다음부터는 묻지 않는다.
// 폰 모드가 아니면(앱 창, 개발 미리보기) 아무것도 하지 않고 안쪽 화면을 그대로 보여 준다.
async function verifyToken(token) {
  try {
    const res = await fetch('/api/settings:get', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' })
    if (res.ok) return { ok: true }
    if (res.status === 401) return { ok: false, message: '토큰이 맞지 않습니다. PC 앱의 설정 > 모바일 접속…에서 토큰을 다시 확인하세요.' }
    if (res.status === 429) return { ok: false, message: '너무 여러 번 틀려서 잠시 막혔습니다. 1분 뒤에 다시 시도하세요.' }
    return { ok: false, message: `PC 가 응답했지만 열지 못했습니다 (${res.status})` }
  } catch {
    return { ok: false, message: 'PC 에 연결하지 못했습니다. PC 앱이 켜져 있고 같은 와이파이인지 확인하세요.' }
  }
}

export function MobileGate({ children }) {
  const gated = usesHttpApi()
  const [state, setState] = useState(gated ? 'checking' : 'open')
  const [input, setInput] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!gated) return
    const saved = getStoredToken()
    if (!saved) {
      setState('need')
      return
    }
    verifyToken(saved).then((r) => {
      if (r.ok) setState('open')
      else {
        setMessage(r.message)
        setState('need')
      }
    })
  }, [gated])

  async function submit(e) {
    e.preventDefault()
    const token = input.trim()
    if (!token) return
    setBusy(true)
    const r = await verifyToken(token)
    setBusy(false)
    if (r.ok) {
      setStoredToken(token)
      setState('open')
    } else {
      setMessage(r.message)
    }
  }

  if (!isMobileMode() || state === 'open') return children
  if (state === 'checking') return <div className="mobile-gate"><p>PC 에 연결하는 중…</p></div>
  return (
    <div className="mobile-gate">
      <form className="mobile-gate-form" onSubmit={submit}>
        <h1>결타래</h1>
        <p>PC 앱의 설정 &gt; 모바일 접속…에 보이는 토큰을 입력하세요. 이 폰 브라우저에만 저장됩니다.</p>
        <input type="text" value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="토큰" aria-label="토큰" />
        {message && (
          <p className="mobile-gate-error" role="alert">
            {message}
          </p>
        )}
        <button type="submit" disabled={busy || input.trim() === ''}>
          {busy ? '확인 중…' : '접속'}
        </button>
      </form>
    </div>
  )
}
