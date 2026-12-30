// Copyright (c) dendr000. MIT License.
// 드래그 복사를 켜고, 복사되면 마우스 옆에 "복사됨"을 잠깐 보여 준다. 규칙은 lib/dragCopy.js.
import { useEffect, useState } from 'react'
import { installDragCopy } from '../lib/dragCopy.js'
import { useAppStore } from '../store/useAppStore.js'

const NOTICE_MS = 900
const NOTICE_WIDTH = 70
const NOTICE_HEIGHT = 28

export function DragCopy() {
  const [notice, setNotice] = useState(null) // { x, y }

  useEffect(() => installDragCopy(document, () => useAppStore.getState().dragCopy, setNotice), [])

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  if (!notice) return null
  const style = {
    left: Math.min(notice.x + 12, window.innerWidth - NOTICE_WIDTH),
    top: Math.min(notice.y + 14, window.innerHeight - NOTICE_HEIGHT),
  }
  return (
    <div className="drag-copy-notice" role="status" style={style}>
      복사됨
    </div>
  )
}
