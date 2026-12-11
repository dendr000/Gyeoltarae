// Copyright (c) dendr000. MIT License.
import { useEffect, useState } from 'react'
import { getApi } from '../lib/api.js'
import { useAppStore } from '../store/useAppStore.js'
import { formatSnapshotTime } from '../../shared/docHistory.js'

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes}B`
  return `${(bytes / 1024).toFixed(1)}KB`
}

// 메뉴 "편집" > "문서 기록" 으로 여는 창: 지금 열린 문서의 저장 이력(덮어쓰기 직전의 옛 글)을 시각순으로 보여 주고, 골라서 미리 보고 되돌린다.
// 되돌리기 전의 현재 글도 사본으로 남는다. 남기는 규칙은 shared/docHistory.js.
export function DocHistoryModal({ onClose }) {
  const openPath = useAppStore((s) => s.openPath)
  const openName = useAppStore((s) => s.openName)
  const flushActiveTabToDisk = useAppStore((s) => s.flushActiveTabToDisk)
  const restoreHistoryVersion = useAppStore((s) => s.restoreHistoryVersion)
  const [items, setItems] = useState(null)
  const [selected, setSelected] = useState(null)
  const [preview, setPreview] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!openPath) return setItems([])
      await flushActiveTabToDisk()
      const list = (await getApi().listDocHistory?.(openPath)) ?? []
      if (cancelled) return
      setItems(list)
      setSelected(list[0]?.id ?? null)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [openPath, flushActiveTabToDisk])

  useEffect(() => {
    let cancelled = false
    async function loadPreview() {
      if (!selected || !openPath) return setPreview('')
      const text = await getApi().readDocHistory?.(openPath, selected)
      if (!cancelled) setPreview(typeof text === 'string' ? text : '')
    }
    loadPreview()
    return () => {
      cancelled = true
    }
  }, [openPath, selected])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function restore() {
    if (!selected) return
    const ok = await restoreHistoryVersion(selected)
    if (!ok) return setMessage('되돌리지 못했습니다.')
    setMessage(`${formatSnapshotTime(selected)} 의 글로 되돌렸습니다. 되돌리기 전의 글도 기록에 남았습니다.`)
    const list = (await getApi().listDocHistory?.(openPath)) ?? []
    setItems(list)
  }

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel doc-history-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>문서 기록</h2>
          <div className="modal-header-actions">
            <button type="button" className="doc-history-btn" title="닫기 (Esc)" onClick={onClose}>
              닫기
            </button>
          </div>
        </div>
        {!openPath ? (
          <p className="doc-history-empty">기록을 볼 문서가 열려 있지 않습니다. 문서를 연 뒤 다시 여세요.</p>
        ) : items === null ? (
          <p className="doc-history-empty">불러오는 중입니다.</p>
        ) : items.length === 0 ? (
          <p className="doc-history-empty">{openName}: 아직 남은 기록이 없습니다. 글을 고쳐 저장하면 이전 글이 기록됩니다.</p>
        ) : (
          <>
            <p className="doc-history-summary" role="status">
              {openName}: 기록 {items.length}개 (최신 순)
            </p>
            <div className="doc-history-body">
              <ul className="doc-history-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`doc-history-item${item.id === selected ? ' active' : ''}`}
                      onClick={() => setSelected(item.id)}
                    >
                      <span className="doc-history-time">{formatSnapshotTime(item.id)}</span>
                      <span className="doc-history-size">{formatSize(item.size)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <pre className="doc-history-preview" aria-label="선택한 기록의 글">{preview}</pre>
            </div>
            <div className="doc-history-actions">
              <button type="button" className="doc-history-btn doc-history-restore" onClick={restore} disabled={!selected}>
                이 글로 되돌리기
              </button>
              <span className="doc-history-note">되돌리기 전의 현재 글도 기록에 남습니다.</span>
            </div>
          </>
        )}
        {message && (
          <p className="doc-history-message" role="status">
            {message}
          </p>
        )}
      </div>
    </div>
  )
}
