// Copyright (c) dendr000. MIT License.
// HTML 에 넣을 글자 바꾸기

// Escapes for both HTML text content AND attribute values (every call site
// in this file ends up in a double-quoted attribute somewhere — doc paths,
// link targets, image names) — missing the quote used to let free-typed
// text like a [[없는 문서"onmouseover=alert(1)]] link target break out of
// its data-doc-target="..." attribute and inject arbitrary attributes.
export function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// escapeHtml 의 반대. applyInline 은 글 전체를 먼저 이스케이프한 뒤 링크를 찾으므로, 링크 대상(문서 이름)을 문서 목록에서
// 찾을 때는 원래 글자로 되돌려야 한다(이름에 & 가 든 문서 [[A&B]] 가 "없는 문서"로 나오던 문제).
export function unescapeHtml(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
}
