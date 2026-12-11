// Copyright (c) dendr000. MIT License.
import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { scanBrokenLinks } from '../lib/brokenLinks.js'
import { nameOfPath } from '../lib/docLinkRewrite.js'

// 메뉴 "편집" > "링크 점검" 으로 여는 창: 작업 폴더 전체 문서에서 없는 문서로 가는 [[링크]](와 같은 이름의 문서가 여럿이라 애매한 링크)를 문서별로 모아 보여 준다.
// 항목을 누르면 그 문서를 열고 편집기의 그 자리로 이동한다. 이 창은 글을 고치지 않는다. 규칙은 lib/brokenLinks.js.
export function LinkCheckModal({ onClose }) {
  const searchIndex = useAppStore((s) => s.searchIndex)
  const docIndex = useAppStore((s) => s.docIndex)
  const openPath = useAppStore((s) => s.openPath)
  const rawText = useAppStore((s) => s.rawText)
  const openFile = useAppStore((s) => s.openFile)
  const requestEditorJump = useAppStore((s) => s.requestEditorJump)
  const [onlyMissing, setOnlyMissing] = useState(false)

  const result = useMemo(() => {
    const docs = Object.entries(searchIndex).map(([path, entry]) => ({
      path,
      name: nameOfPath(path),
      // 지금 열어 둔 문서는 아직 저장 전 글일 수 있어 화면의 글로 본다.
      content: path === openPath ? rawText : entry.content,
    }))
    return scanBrokenLinks(docs, docIndex)
  }, [searchIndex, docIndex, openPath, rawText])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function jump(group, issue) {
    onClose()
    await openFile(group.path, group.name)
    requestEditorJump(issue.offset)
  }

  const groups = result.groups
    .map((g) => ({ ...g, issues: onlyMissing ? g.issues.filter((i) => i.kind === 'missing') : g.issues }))
    .filter((g) => g.issues.length > 0)
  const total = result.missing + result.ambiguous

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel doc-check-panel link-check-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>링크 점검</h2>
          <div className="modal-header-actions">
            <button type="button" className="doc-check-close" title="닫기 (Esc)" onClick={onClose}>
              닫기
            </button>
          </div>
        </div>
        <p className="doc-check-summary" role="status">
          {total === 0
            ? `문서 ${result.docCount}개에서 깨진 링크를 찾지 못했습니다`
            : `문서 ${result.docCount}개 중 ${result.groups.length}개에서 없는 문서 링크 ${result.missing}곳, 애매한 링크 ${result.ambiguous}곳`}
        </p>
        {result.ambiguous > 0 && (
          <label className="link-check-filter">
            <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
            없는 문서만 보기
          </label>
        )}
        <div className="link-check-groups">
          {groups.map((group) => (
            <section key={group.path} className="link-check-group">
              <h3 className="link-check-doc" title={group.path}>
                {group.name} <span className="link-check-count">{group.issues.length}곳</span>
              </h3>
              <ul className="doc-check-list">
                {group.issues.map((issue) => (
                  <li key={`${issue.offset}-${issue.target}`}>
                    <button
                      type="button"
                      className={`doc-check-item ${issue.kind === 'missing' ? 'doc-check-warn' : 'doc-check-info'}`}
                      onClick={() => jump(group, issue)}
                      title="눌러서 그 문서의 그 자리로 이동"
                    >
                      <span className="doc-check-line">{issue.line}줄</span>
                      <span className="doc-check-text">
                        <strong>[[{issue.target}]]</strong>
                        <span>
                          {issue.kind === 'missing'
                            ? '그 이름의 문서가 없습니다'
                            : `같은 이름의 문서가 ${issue.count}개라 어느 쪽인지 정해지지 않습니다 ([[이름(폴더)]] 로 구분할 수 있습니다)`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="doc-check-note">코드블록과 글 속 코드 안은 점검하지 않습니다. 이 창은 글을 고치지 않고 위치만 알려 줍니다.</p>
      </div>
    </div>
  )
}
