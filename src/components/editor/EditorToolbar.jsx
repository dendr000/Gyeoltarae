// Copyright (c) dendr000. MIT License.
// 편집창 위의 도구 모음.
import {
  Heading1,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript,
  Subscript,
  Palette,
  Asterisk,
  List,
  Quote,
  Minus,
  ListTree,
  ListMusic,
  ChevronDown,
  Sparkles,
  Table2,
  Tags,
  Tag,
  Database,
  LayoutTemplate,
  Image as ImageIcon,
  Zap,
  WandSparkles,
  BookmarkPlus,
  ListOrdered,
} from 'lucide-react'
import { ColorPicker } from '../ColorPicker.jsx'
import { FOLDING_TEMPLATE } from './insertText.js'

function ToolbarButton({ icon: Icon, label, title, onClick, active = false }) {
  return (
    <button type="button" className={`toolbar-btn ${active ? 'active' : ''}`} title={title} onClick={onClick}>
      <Icon size={14} strokeWidth={2} />
      <span>{label}</span>
    </button>
  )
}

export function EditorToolbar({
  toolbarRef,
  wrap,
  linePrefix,
  blockInsert,
  handleColorPicked,
  setGradientModal,
  openTableEditor,
  insertCategory,
  insertAlias,
  insertDataRef,
  insertTemplateCall,
  insertImageRef,
  openPlaylistEditor,
  openSnippetBrowser,
  openSnippetModalWithSelection,
  snippetSuggestEnabled,
  toggleSnippetSuggest,
  editorLineNumbers,
  setEditorLineNumbers,
}) {
  return (
    <div className="editor-toolbar" ref={toolbarRef}>
      <div className="toolbar-group">
        <ToolbarButton icon={Heading1} label="제목" title="제목 (=텍스트=)" onClick={() => wrap('=')} />
        <ToolbarButton icon={List} label="목록" title="목록 (* 항목)" onClick={() => linePrefix('* ')} />
        <ToolbarButton icon={Quote} label="인용" title="인용 (> 인용)" onClick={() => linePrefix('> ')} />
        <ToolbarButton icon={Minus} label="구분선" title="구분선" onClick={() => blockInsert('----')} />
        <ToolbarButton icon={ListTree} label="목차" title="자동 목차 ([목차])" onClick={() => blockInsert('[목차]')} />
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <ToolbarButton icon={Bold} label="굵게" title="굵게 ('''텍스트''')" onClick={() => wrap("'''")} />
        <ToolbarButton icon={Italic} label="기울임" title="기울임 (''텍스트'')" onClick={() => wrap("''")} />
        <ToolbarButton icon={Underline} label="밑줄" title="밑줄 (__텍스트__)" onClick={() => wrap('__')} />
        <ToolbarButton icon={Strikethrough} label="취소선" title="취소선 (~~텍스트~~)" onClick={() => wrap('~~')} />
        <ToolbarButton icon={Superscript} label="위첨자" title="위첨자 (^^텍스트^^)" onClick={() => wrap('^^')} />
        <ToolbarButton icon={Subscript} label="아래첨자" title="아래첨자 (,,텍스트,,)" onClick={() => wrap(',,')} />
        <span className="toolbar-color-label">
          <Palette size={14} strokeWidth={2} />
          글자색
        </span>
        <ColorPicker value={null} onChange={handleColorPicked} title="글자 색 (선택한 텍스트에 적용)" />
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <ToolbarButton icon={Asterisk} label="각주" title="각주 ([* 내용])" onClick={() => wrap('[* ', ']')} />
        <ToolbarButton
          icon={ChevronDown}
          label="접기"
          title="접기/펼치기 블록 삽입"
          onClick={() => blockInsert(FOLDING_TEMPLATE)}
        />
        <ToolbarButton
          icon={Sparkles}
          label="그라데이션"
          title="그라데이션 편집기 열기 (텍스트/표 셀 모두 안에서 전환 가능)"
          onClick={() => setGradientModal({ mode: 'text' })}
        />
        <ToolbarButton icon={Table2} label="표" title="표 삽입/편집" onClick={openTableEditor} />
        <ToolbarButton icon={Tags} label="분류" title="분류 추가 ([[분류:이름]])" onClick={insertCategory} />
        <ToolbarButton
          icon={Tag}
          label="별칭"
          title="검색용 별칭 추가 ([[별칭:이름]] — 이 이름으로 검색하면 이 문서가 나옴, 화면엔 표시 안 됨)"
          onClick={insertAlias}
        />
        <ToolbarButton
          icon={Database}
          label="자료 불러오기"
          title="저장된 자료 카드 삽입 ([[자료:유형/이름]], 그 줄에 단독으로 있어야 카드로 보임)"
          onClick={insertDataRef}
        />
        <ToolbarButton
          icon={LayoutTemplate}
          label="틀 불러오기"
          title="틀 삽입 ({{틀:이름}}, 매개변수 지정 가능 — 실제 나무위키 틀 문법)"
          onClick={insertTemplateCall}
        />
        <ToolbarButton
          icon={ImageIcon}
          label="이미지"
          title="이미지·음악(mp3) 가져오기 ([[파일:이름]] — 파일 선택 후 바로 삽입, 그 줄에 단독으로 있어야 그림이나 재생 막대로 보임)"
          onClick={insertImageRef}
        />
        <ToolbarButton
          icon={ListMusic}
          label="재생목록"
          title="음악 재생목록 만들기 — 커서를 재생목록 안에 두고 누르면 그 목록을 고칩니다"
          onClick={openPlaylistEditor}
        />
        <ToolbarButton
          icon={Zap}
          label="상용구 삽입"
          title="등록된 상용구 전체 목록에서 골라 삽입 (앞 9개는 숫자키 1~9로도 선택 — 발동 단축어를 직접 타이핑해도 자동완성됨)"
          onClick={openSnippetBrowser}
        />
        <ToolbarButton
          icon={BookmarkPlus}
          label="상용구 등록"
          title="새 상용구 등록 (Alt+T) — 글자를 선택해 두면 그 내용이 본문에 채워진 채로 열림"
          onClick={openSnippetModalWithSelection}
        />
        <ToolbarButton
          icon={WandSparkles}
          label="추천 팝업"
          active={snippetSuggestEnabled}
          title={
            snippetSuggestEnabled
              ? '타이핑 중 상용구 추천 팝업 켜짐 (Alt+Shift+T 또는 클릭하면 꺼짐)'
              : '타이핑 중 상용구 추천 팝업 꺼짐 (Alt+Shift+T 또는 클릭하면 켜짐)'
          }
          onClick={toggleSnippetSuggest}
        />
        <ToolbarButton
          icon={ListOrdered}
          label="줄 번호"
          active={editorLineNumbers}
          title={
            editorLineNumbers
              ? '줄 번호와 줄 강조 점 켜짐 (클릭하면 꺼짐) — 줄 왼쪽의 점을 누르면 그 줄이 강조됩니다'
              : '줄 번호와 줄 강조 점 꺼짐 (클릭하면 켜짐)'
          }
          onClick={() => setEditorLineNumbers(!editorLineNumbers)}
        />
      </div>
    </div>
  )
}
