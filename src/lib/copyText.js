// Copyright (c) dendr000. MIT License.

// 글자를 클립보드에 복사한다. 앱 창에서는 PC 쪽(main)이 복사해서 창 포커스와 무관하게 되고("Document is not focused" 오류 방지),
// 그게 없으면 브라우저 방식, 그것도 막히면(사설 IP 의 http 주소) 숨은 입력칸 + execCommand 로 복사한다. 모두 안 되면 오류를 던진다.
export async function copyText(text, { api, clipboard, doc } = {}) {
  const value = String(text ?? '')
  if (typeof api?.copyText === 'function') {
    await api.copyText(value)
    return
  }
  const nav = clipboard ?? (typeof navigator !== 'undefined' ? navigator.clipboard : undefined)
  if (nav?.writeText) {
    try {
      await nav.writeText(value)
      return
    } catch {
      // 아래 대체 방식으로
    }
  }
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined)
  if (d?.body && typeof d.execCommand === 'function') {
    const area = d.createElement('textarea')
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    d.body.appendChild(area)
    area.select()
    let ok = false
    try {
      ok = d.execCommand('copy')
    } finally {
      d.body.removeChild(area)
    }
    if (ok) return
  }
  throw new Error('복사하지 못했습니다. 보이는 글자를 직접 입력하세요.')
}
