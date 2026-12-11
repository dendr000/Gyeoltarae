// Copyright (c) dendr000. MIT License.
import { useEffect, useRef, useState } from 'react'
import { getApi } from '../lib/api.js'
import { copyText } from '../lib/copyText.js'

// 누르면 글자를 복사하고, 버튼 글자가 잠깐 "복사됨"(실패하면 "실패")으로 바뀌어 눌렸는지 바로 알 수 있게 하는 버튼.
export function CopyButton({ text, label = '복사', onError }) {
  const [state, setState] = useState('idle') // idle | done | failed
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function handleClick() {
    clearTimeout(timer.current)
    try {
      await copyText(text, { api: getApi() })
      setState('done')
      onError?.('')
    } catch (err) {
      setState('failed')
      onError?.(err?.message ?? '복사하지 못했습니다')
    }
    timer.current = setTimeout(() => setState('idle'), 1500)
  }

  const shown = state === 'done' ? '복사됨' : state === 'failed' ? '실패' : label
  return (
    <button type="button" tabIndex={-1} className={`copy-btn copy-btn-${state}`} onClick={handleClick} aria-live="polite">
      {shown}
    </button>
  )
}
