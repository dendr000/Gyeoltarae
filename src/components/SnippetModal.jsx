import { useMemo, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { getApi } from '../lib/api.js'
import { errorText } from '../lib/errorText.js'
import { SnippetFolderTab } from './SnippetFolderTab.jsx'

// 목록에 한꺼번에 그리는 최대 줄 수. 폴더를 가리지 않은 '전체'에서 상용구가 수천 개면 다 그릴 때 글자 하나 칠 때마다
// 느려지므로 앞쪽만 그리고 나머지는 폴더 선택·검색으로 좁히게 한다.
const MAX_LIST_ROWS = 300

function getCategories(snippetIndex) {
  const set = new Set()
  for (const entry of Object.values(snippetIndex)) set.add(entry.category)
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'))
}

// Galpi의 "스마트 상용구 관리" 모달을 그대로 본떠 만듦 — 폴더 선택, 팝업/스페이스바 치환
// 두 스위치, 단축어+본문 등록 폼(한 화면에서 같이 입력), 일괄 등록, 검색, 목록까지 전부
// 이 모달 하나 안에서 끝남(예전엔 사이드바에 흩어진 인라인 폼이었는데, Galpi를 쓰던 사용자
// 입장에서 화면이 너무 달라 혼란스럽다는 피드백을 받아 원본 레이아웃에 맞춰 다시 만듦).
export function SnippetModal({ onClose, onOpenInEditor, initialContent = '' }) {
  const snippetIndex = useAppStore((s) => s.snippetIndex)
  const createSnippetWithContent = useAppStore((s) => s.createSnippetWithContent)
  const bulkCreateSnippets = useAppStore((s) => s.bulkCreateSnippets)
  const deleteSnippet = useAppStore((s) => s.deleteSnippet)
  const showNotice = useAppStore((s) => s.showNotice)
  const requestConfirm = useAppStore((s) => s.requestConfirm)
  const snippetSuggestEnabled = useAppStore((s) => s.snippetSuggestEnabled)
  const setSnippetSuggestEnabled = useAppStore((s) => s.setSnippetSuggestEnabled)
  const snippetSpaceExpandEnabled = useAppStore((s) => s.snippetSpaceExpandEnabled)
  const setSnippetSpaceExpandEnabled = useAppStore((s) => s.setSnippetSpaceExpandEnabled)
  const requestPrompt = useAppStore((s) => s.requestPrompt)
  // 여기서 고른 폴더가 곧 "활성 폴더"(에디터가 쓰는 범위) — 닫을 때 '전체'로 자동 복귀할지는
  // 아래 체크박스 설정이 정함(스토어의 closeSnippetModal).
  const folder = useAppStore((s) => s.activeSnippetFolder)
  const setFolder = useAppStore((s) => s.setActiveSnippetFolder)
  const snippetResetFolderOnClose = useAppStore((s) => s.snippetResetFolderOnClose)
  const setSnippetResetFolderOnClose = useAppStore((s) => s.setSnippetResetFolderOnClose)

  // 아직 상용구가 하나도 없는 새 폴더는 snippetIndex에서 뽑을 수 없으므로(실제로 저장된
  // 파일이 있어야만 카테고리로 잡힘) "+"로 새 폴더 이름을 받으면 여기 따로 기억해 뒀다가
  // 드롭다운에 얹어줌 — 첫 상용구를 그 폴더에 저장하고 나면 snippetIndex 쪽에도 잡히므로
  // 그 뒤로는 이 목록이 없어도 계속 보임.
  const [extraCategories, setExtraCategories] = useState([])
  // 복귀를 꺼 둔 채 저장된 활성 폴더가 (비어 있어서) 아직 목록에 없을 수도 있으므로 그것도 선택지에
  // 포함 — 안 그러면 <select> 가 실제 값과 다른 항목을 보여줌.
  const categories = useMemo(
    () =>
      [...new Set([...getCategories(snippetIndex), ...extraCategories, ...(folder === '전체' ? [] : [folder])])].sort(
        (a, b) => a.localeCompare(b, 'ko'),
      ),
    [snippetIndex, extraCategories, folder],
  )
  const [title, setTitle] = useState('')
  // initialContent — Alt+T 로 열렸고 그 순간 에디터에 선택 영역이 있었으면 "본문" 칸을 미리
  // 채워서 옴(단축어만 새로 입력하면 바로 등록). 모달은 매번 새로 마운트되므로 초깃값으로 충분.
  const [content, setContent] = useState(initialContent)
  const [editingKey, setEditingKey] = useState(null)
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkResult, setBulkResult] = useState('')
  const [search, setSearch] = useState('')
  // 'snippets' = 등록·목록, 'folders' = 폴더별 자동 추천 사용 체크
  const [tab, setTab] = useState(() => useAppStore.getState().snippetModalInitialTab)

  const targetCategory = folder === '전체' ? '공통' : folder

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return Object.values(snippetIndex)
      .filter((e) => folder === '전체' || e.category === folder)
      .filter((e) => !q || e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q))
      .sort((a, b) => a.category.localeCompare(b.category, 'ko') || a.title.localeCompare(b.title, 'ko'))
  }, [snippetIndex, folder, search])

  const handleCancelEdit = () => {
    setEditingKey(null)
    setTitle('')
    setContent('')
  }

  const handleAddFolder = async () => {
    const result = await requestPrompt({
      title: '새 폴더',
      fields: [{ key: 'name', label: '폴더 이름', placeholder: '예: 무협' }],
    })
    const name = result?.name?.trim()
    if (!name) return
    getApi().refocusWindow?.()
    setExtraCategories((prev) => (prev.includes(name) ? prev : [...prev, name]))
    setFolder(name)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return
    getApi().refocusWindow?.()
    // 그만두었거나 실패하면 친 글을 그대로 둔다.
    try {
      const editing = editingKey ? snippetIndex[editingKey] : null
      if (!(await createSnippetWithContent(targetCategory, title.trim(), content, { editing }))) return
    } catch (err) {
      showNotice(`상용구를 저장하지 못했습니다. ${errorText(err)}`)
      return
    }
    handleCancelEdit()
  }

  const handleEdit = (entry) => {
    setEditingKey(`${entry.category}/${entry.title}`)
    setFolder(entry.category)
    setTitle(entry.title)
    setContent(entry.content)
  }

  const handleDelete = async (entry) => {
    const message = `"${entry.title}" 상용구를 휴지통으로 이동할까요?`
    if (!(await requestConfirm({ title: '삭제', message, confirmLabel: '삭제', danger: true }))) return
    const deleted = await deleteSnippet(entry.category, entry.title)
    if (deleted && editingKey === `${entry.category}/${entry.title}`) handleCancelEdit()
  }

  const handleBulkSubmit = async (e) => {
    e.preventDefault()
    if (!bulkText.trim()) return
    getApi().refocusWindow?.()
    try {
      const { added, skipped } = await bulkCreateSnippets(targetCategory, bulkText)
      const skippedText = skipped > 0 ? `이미 있어서 ${skipped}개 건너뜀` : ''
      setBulkResult([added > 0 ? `${added}개 등록됨` : '등록된 항목 없음', skippedText].filter(Boolean).join(', '))
      if (added > 0 && skipped === 0) setBulkText('')
    } catch (err) {
      setBulkResult(`등록하다가 멈췄습니다. ${errorText(err)}`)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel snippet-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>상용구</h2>
          <button className="modal-close-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="snippet-modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'snippets'}
            className={`snippet-modal-tab${tab === 'snippets' ? ' active' : ''}`}
            onClick={() => setTab('snippets')}
          >
            상용구
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'folders'}
            className={`snippet-modal-tab${tab === 'folders' ? ' active' : ''}`}
            onClick={() => setTab('folders')}
          >
            폴더별 사용
          </button>
        </div>

        {tab === 'snippets' && (
          <div className="snippet-modal-folder-row">
            <select value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="전체">전체</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button type="button" className="modal-secondary-btn" title="새 폴더" onClick={handleAddFolder}>
              + 폴더
            </button>
          </div>
        )}

        <div className="snippet-modal-toggle-row">
          <label className="modal-checkbox-row">
            <input
              type="checkbox"
              checked={snippetSuggestEnabled}
              onChange={(e) => setSnippetSuggestEnabled(e.target.checked)}
            />
            타이핑 중 추천 팝업
          </label>
          <label className="modal-checkbox-row">
            <input
              type="checkbox"
              checked={snippetSpaceExpandEnabled}
              onChange={(e) => setSnippetSpaceExpandEnabled(e.target.checked)}
            />
            스페이스바 자동 치환
          </label>
          <label
            className="modal-checkbox-row"
            title="폴더를 골라 정리한 뒤 이 창을 닫으면, 에디터에서 모든 폴더의 상용구를 다시 쓸 수 있게 '전체'로 되돌립니다. 끄면 고른 폴더(와 '공통')의 상용구만 계속 쓰입니다."
          >
            <input
              type="checkbox"
              checked={snippetResetFolderOnClose}
              onChange={(e) => setSnippetResetFolderOnClose(e.target.checked)}
            />
            닫으면 &apos;전체&apos;로 자동 복귀
          </label>
        </div>

        {tab === 'folders' && <SnippetFolderTab />}

        {tab === 'snippets' && (
          <>
          <form className="snippet-modal-form-row" onSubmit={handleSubmit}>
            <input type="text" placeholder="단축어" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
            <textarea placeholder="본문 (커서: {#})" value={content} onChange={(e) => setContent(e.target.value)} rows={1} />
            <button type="submit" className="snippet-inline-submit-btn">
              {editingKey ? '저장' : '추가'}
            </button>
            {editingKey && (
              <button type="button" className="modal-secondary-btn" onClick={handleCancelEdit}>
                취소
              </button>
            )}
            <button type="button" className="modal-secondary-btn" onClick={() => setBulkMode((v) => !v)}>
              일괄
            </button>
          </form>

          {bulkMode && (
            <form className="snippet-modal-bulk-row" onSubmit={handleBulkSubmit}>
              <textarea placeholder="단축어::::본문" value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={3} />
              <div className="snippet-inline-form-actions">
                <button type="submit" className="snippet-inline-submit-btn">
                  일괄 등록
                </button>
                {bulkResult && <span className="snippet-inline-result">{bulkResult}</span>}
              </div>
            </form>
          )}

          <input
            type="text"
            className="snippet-modal-search-input"
            placeholder="검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="snippet-modal-list">
            {list.length === 0 ? (
              <div className="dict-modal-empty">등록된 상용구가 없습니다.</div>
            ) : (
              list.slice(0, MAX_LIST_ROWS).map((entry) => (
                <div key={`${entry.category}/${entry.title}`} className="snippet-modal-row">
                  <span className="snippet-modal-row-category">{entry.category}</span>
                  <span className="snippet-modal-row-title">{entry.title}</span>
                  <span className="snippet-modal-row-content">{entry.content.replace(/\s+/g, ' ')}</span>
                  <button
                    type="button"
                    className="snippet-modal-row-btn"
                    title="에디터에서 열기"
                    onClick={() => onOpenInEditor(entry.category, entry.title)}
                  >
                    ⤢
                  </button>
                  <button type="button" className="snippet-modal-row-btn" title="수정" onClick={() => handleEdit(entry)}>
                    ✎
                  </button>
                  <button
                    type="button"
                    className="snippet-modal-row-btn snippet-modal-row-delete"
                    title="삭제"
                    onClick={() => handleDelete(entry)}
                  >
                    ×
                  </button>
                </div>
              ))
            )}
            {list.length > MAX_LIST_ROWS && (
              <div className="dict-modal-empty">
                {list.length}개 중 앞의 {MAX_LIST_ROWS}개만 보입니다. 폴더를 고르거나 검색해서 좁혀 보세요.
              </div>
            )}
          </div>
          </>
        )}
      </div>
    </div>
  )
}
