// Copyright (c) dendr000. MIT License.

// 작품 폴더(소설·웹툰·만화)를 새로 만들 때 자동으로 생기는 문서에는 분류 태그 아래에 목차와 clearfix 줄이 함께 들어간다.
// 분류 태그가 채워진 글 끝에 빈 줄 하나를 두고 두 줄을 붙인다. 이미 [목차] 나 [clearfix] 가 있으면 그 줄은 다시 넣지 않는다.
export const WORK_DOC_HEADER_LINES = ['[목차]', '[clearfix]']

export function appendTocAndClearfix(content) {
  const text = content ?? ''
  const present = new Set(text.split(/\r?\n/).map((line) => line.trim()))
  const missing = WORK_DOC_HEADER_LINES.filter((line) => !present.has(line))
  if (missing.length === 0) return text
  const body = text.replace(/\s+$/, '')
  const prefix = body === '' ? '' : `${body}\n\n`
  return `${prefix}${missing.join('\n')}\n`
}
