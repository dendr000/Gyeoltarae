// Copyright (c) dendr000. MIT License.
// 이미지 이름·상용구 추천 팝업의 화면.

export function FileSuggestMenu({ fileSuggest, imageIndex, selectFileSuggestItem }) {
  return (
    <div className="file-suggest-menu" style={{ top: fileSuggest.top, left: fileSuggest.left }}>
      {fileSuggest.items.length === 0 ? (
        <div className="file-suggest-empty">일치하는 이미지·음악이 없습니다.</div>
      ) : (
        fileSuggest.items.map((name, i) => (
          <div
            key={name}
            className={`file-suggest-item ${i === fileSuggest.activeIndex ? 'active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault()
              selectFileSuggestItem(name)
            }}
          >
            {imageIndex[name].kind === 'audio' ? (
              <span className="file-suggest-thumb audio-thumb" />
            ) : (
              <img className="file-suggest-thumb" src={imageIndex[name].dataUrl} alt="" />
            )}
            <span>{name}</span>
          </div>
        ))
      )}
    </div>
  )
}

export function SnippetSuggestMenu({ snippetSuggest, selectSnippetSuggestItem }) {
  return (
    <div className="file-suggest-menu snippet-suggest-menu" style={{ top: snippetSuggest.top, left: snippetSuggest.left }}>
      {snippetSuggest.items.length === 0 ? (
        <div className="file-suggest-empty">일치하는 상용구가 없습니다.</div>
      ) : (
        snippetSuggest.items.map((entry, i) => (
          <div
            key={`${entry.category}/${entry.title}`}
            className={`file-suggest-item ${i === snippetSuggest.activeIndex ? 'active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault()
              selectSnippetSuggestItem(entry)
            }}
          >
            {snippetSuggest.mode === 'browse' && i < 9 && <span className="snippet-suggest-badge">{i + 1}</span>}
            <span>{entry.title}</span>
            <span className="snippet-suggest-category">{entry.category}</span>
          </div>
        ))
      )}
    </div>
  )
}
