// Copyright (c) dendr000. MIT License.

// ``` 코드블록의 언어 이름이 info / warning / tip 이면 코드가 아니라 색 있는 안내 상자(콜아웃)로 그린다.
// 상자 안은 본문과 같은 문법(굵게, 링크, 표 등)을 쓴다. 종류를 늘리려면 아래 표에 한 줄 추가하면 된다.
// 이름은 대소문자를 구분하지 않고, 한글 이름도 같이 받는다.
export const CALLOUT_TYPES = {
  info: { label: '정보', aliases: ['info', '정보'] },
  warning: { label: '주의', aliases: ['warning', 'warn', '주의', '경고'] },
  tip: { label: '팁', aliases: ['tip', '팁'] },
}

const ALIAS_TO_TYPE = new Map(
  Object.entries(CALLOUT_TYPES).flatMap(([type, { aliases }]) => aliases.map((alias) => [alias, type])),
)

// 코드블록 언어 이름이 안내 상자 종류면 그 종류('info' | 'warning' | 'tip'), 아니면 null.
export function resolveCalloutType(lang) {
  if (typeof lang !== 'string') return null
  return ALIAS_TO_TYPE.get(lang.trim().toLowerCase()) ?? null
}
