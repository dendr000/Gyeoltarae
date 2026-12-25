// Copyright (c) dendr000. MIT License.

// 문서를 저장하려는데 그사이 다른 창이나 다른 프로그램이 파일을 바꿨는지. 메인 프로세스와 가짜 API 가 함께 쓴다.
//   disk: 지금 디스크의 글(없으면 null), expected: 이 창이 마지막으로 읽거나 쓴 글(모르면 확인하지 않음), next: 새로 쓸 글
// 파일이 없거나 비어 있으면 덮어도 잃을 글이 없고, 줄바꿈 방식(CRLF/LF)만 다른 것은 바뀐 것으로 보지 않는다.
export function isSaveConflict({ disk, expected, next }) {
  if (typeof expected !== 'string' || !disk) return false
  const now = unifyNewlines(disk)
  return now !== unifyNewlines(expected) && now !== unifyNewlines(next)
}

function unifyNewlines(text) {
  return text.replace(/\r\n/g, '\n')
}
