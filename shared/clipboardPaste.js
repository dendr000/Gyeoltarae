// Copyright (c) dendr000. MIT License.

// 우클릭으로 붙일 만한 글인지. 글이 없으면(그림만 복사한 경우 등) 붙이지 않는다. 한 줄 칸은 줄바꿈을 버리므로, 줄바꿈뿐인 글을
// 붙이면 고른 글만 지워진다.
export function hasPasteText(text, singleLine) {
  return singleLine ? /[^\r\n]/.test(text) : text !== ''
}
