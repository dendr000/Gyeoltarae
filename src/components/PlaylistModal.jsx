// Copyright (c) dendr000. MIT License.
// 음악 재생목록을 만들고 고치는 창: 곡 고르기, 순서 바꾸기, 빼기, 제목, 반복. 문법 규칙은 lib/playlistBlock.js.
import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'

// 곡을 넣고 빼도 입력 칸의 커서가 그대로 있게 한다.
const keepFocus = (e) => e.preventDefault()

function RowButton({ icon, title, disabled, onClick }) {
  // Tab 은 입력 칸에서 입력 칸으로 가도록 줄 옆 단추는 건너뛴다.
  return (
    <button type="button" className="playlist-row-button" tabIndex={-1} title={title} aria-label={title} disabled={disabled} onMouseDown={keepFocus} onClick={onClick}>
      <span className={`playlist-icon playlist-icon-${icon}`} />
    </button>
  )
}

// initial: 고칠 목록({ title, repeat, items }) 또는 새 목록이면 {}
export function PlaylistModal({ initial, onCancel, onConfirm }) {
  const imageIndex = useAppStore((s) => s.imageIndex)
  const [title, setTitle] = useState(initial.title ?? '')
  const [repeat, setRepeat] = useState(initial.repeat ?? false)
  const [items, setItems] = useState(initial.items ?? [])
  const [query, setQuery] = useState('')
  const isNew = initial.items === undefined

  const chosen = new Set(items.map((item) => item.name))
  const songs = Object.values(imageIndex).filter((entry) => entry.kind === 'audio').map((entry) => entry.name).sort((a, b) => a.localeCompare(b, 'ko'))
  const word = query.trim().toLowerCase()
  const choices = songs.filter((name) => !chosen.has(name) && name.toLowerCase().includes(word))

  const add = (name) => setItems([...items, { name, options: '' }])
  const remove = (index) => setItems(items.filter((_, i) => i !== index))
  const move = (index, step) => {
    const next = [...items]
    next.splice(index + step, 0, ...next.splice(index, 1))
    setItems(next)
  }
  const confirm = () => items.length > 0 && onConfirm({ title, repeat, items })

  // Esc 는 닫기. 커서가 창 안에 없을 때도 되도록 문서 전체에서 받는다.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.isComposing) onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  // 제목 칸의 Enter 는 적용, 찾기 칸의 Enter 는 맨 위 곡 넣기. 한글을 조합하는 중의 Enter 는 글자를 끝내는 것이라 넘긴다.
  function handleKeyDown(e) {
    if (e.nativeEvent.isComposing || e.key !== 'Enter' || !e.target.dataset.enter) return
    e.preventDefault()
    if (e.target.dataset.enter === 'confirm') confirm()
    else if (word && choices.length > 0) {
      add(choices[0])
      setQuery('')
    }
  }

  let emptyText = '찾는 음악이 없습니다.'
  if (songs.length === 0) emptyText = '등록한 음악이 없습니다. 사이드바 "음악" 공간에 mp3 를 먼저 넣으세요.'
  else if (!word) emptyText = '등록한 음악이 모두 목록에 들어 있습니다.'

  // 고치던 내용을 잃지 않게 창 바깥을 눌러도 닫지 않는다.
  return (
    <div className="modal-backdrop">
      <div className="modal-panel playlist-modal-panel" role="dialog" aria-label="재생목록" onKeyDown={handleKeyDown}>
        <div className="modal-header">
          <h2>{isNew ? '재생목록 만들기' : '재생목록 고치기'}</h2>
          <button type="button" className="playlist-row-button" tabIndex={-1} title="적용하지 않고 닫기" aria-label="닫기" onClick={onCancel}>
            <span className="playlist-icon playlist-icon-close" />
          </button>
        </div>

        <input className="playlist-input" data-enter="confirm" value={title} placeholder="제목 (비워도 됩니다)" aria-label="재생목록 제목" autoFocus onChange={(e) => setTitle(e.target.value)} />
        <label className="modal-checkbox-row playlist-repeat-row">
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          마지막 곡이 끝나면 처음부터 반복
        </label>

        <div className="playlist-section-label">목록에 든 곡 {items.filter((item) => item.raw === undefined).length}개</div>
        <ol className="playlist-rows">
          {items.length === 0 && <li className="playlist-empty">아래에서 곡을 눌러 넣으세요.</li>}
          {items.map((item, i) => (
            <li key={`${i}:${item.name ?? item.raw}`} className="playlist-row">
              <span className="playlist-row-name" title={item.name ?? item.raw}>
                {item.name ?? item.raw}
              </span>
              {item.raw !== undefined && <span className="playlist-row-note">글</span>}
              {item.name !== undefined && !songs.includes(item.name) && <span className="playlist-row-note missing">음악 없음</span>}
              <RowButton icon="up" title="위로" disabled={i === 0} onClick={() => move(i, -1)} />
              <RowButton icon="down" title="아래로" disabled={i === items.length - 1} onClick={() => move(i, 1)} />
              <RowButton icon="close" title="목록에서 빼기 (파일은 지우지 않습니다)" onClick={() => remove(i)} />
            </li>
          ))}
        </ol>

        <div className="playlist-section-label">넣을 곡 고르기</div>
        <input className="playlist-input" data-enter="add" value={query} placeholder="이름으로 찾기 (Enter: 맨 위 곡 넣기)" aria-label="음악 이름으로 찾기" onChange={(e) => setQuery(e.target.value)} />
        <div className="playlist-rows">
          {choices.length === 0 && <div className="playlist-empty">{emptyText}</div>}
          {choices.map((name) => (
            <button key={name} type="button" className="playlist-row playlist-choice" tabIndex={-1} title={`${name} 넣기`} onMouseDown={keepFocus} onClick={() => add(name)}>
              <span className="playlist-icon playlist-icon-plus" />
              <span className="playlist-row-name">{name}</span>
            </button>
          ))}
        </div>

        <div className="modal-actions">
          <button type="button" className="modal-cancel-btn" onClick={onCancel}>
            취소
          </button>
          <button type="button" className="modal-confirm-btn" disabled={items.length === 0} title={items.length === 0 ? '곡을 하나 이상 넣으세요' : undefined} onClick={confirm}>
            {isNew ? '넣기' : '적용'}
          </button>
        </div>
      </div>
    </div>
  )
}
