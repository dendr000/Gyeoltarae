// Copyright (c) dendr000. MIT License.
import { useEffect, useRef } from 'react'
import { getApi } from '../lib/api.js'

// 앱 안의 확인 창. 열리면 확인 단추에 포커스가 있어서 Enter 한 번으로 확인되고, Esc 는 취소다.
// (Windows 의 Electron 은 새로 뜬 단추가 포커스된 것처럼 보여도 키 입력이 안 올 때가 있어, PromptModal 처럼 창 포커스를 한 번 맞춘 뒤 다시 포커스한다.)
export function ConfirmModal({ title = '확인', message, confirmLabel = '확인', danger = false, onConfirm, onCancel }) {
  const confirmRef = useRef(null)

  useEffect(() => {
    confirmRef.current?.focus()
    getApi()
      .refocusWindow?.()
      ?.then(() => confirmRef.current?.focus())
  }, [])

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        className="modal-panel confirm-modal-panel"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
      >
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <p className="confirm-modal-message">{message}</p>
        <div className="modal-actions">
          <button className="modal-cancel-btn" onClick={onCancel} tabIndex={-1}>
            취소
          </button>
          <button
            ref={confirmRef}
            className={danger ? 'modal-confirm-btn confirm-modal-danger' : 'modal-confirm-btn'}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
