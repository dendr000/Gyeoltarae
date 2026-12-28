// Copyright (c) dendr000. MIT License.
// 문서 원문과 편집창(textarea)의 글자 자리를 맞추는 규칙. 시험: tests/lib/editorText.test.js
// 입력 칸은 줄바꿈을 늘 한 글자(\n)로 바꿔 갖고 있어서, 줄바꿈이 두 글자(CRLF, \r\n)인 문서는 줄마다 한 칸씩 자리가 어긋난다.

export function toEditorText(raw) {
  return raw.replace(/\r\n?/g, '\n')
}

// 원문에서 센 자리(offset)를 편집창에서 센 자리로.
export function toEditorOffset(raw, offset) {
  return toEditorText(raw.slice(0, offset)).length
}
