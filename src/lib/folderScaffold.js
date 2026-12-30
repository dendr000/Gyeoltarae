// Copyright (c) dendr000. MIT License.

// 폴더별 "새 폴더 구성". 폴더(예: AI챗/BABE)의 우클릭 메뉴 "새 폴더 구성 설정…"에서 문서 이름 목록(01 페르소나 …)을
// 정해 두면, 그 폴더 안에 하위 폴더를 만들 때 그 문서들이 새 폴더 안에 자동으로 만들어진다.
// 설정은 그 폴더 안의 숨김 파일 하나에 { "files": ["01 페르소나", ...] } 로 저장한다 — 폴더를 옮기거나 이름을 바꿔도
// 설정이 같이 따라가도록. 설정이 있는 폴더 바로 아래에 만드는 폴더에만 적용되고(더 아래 폴더로는 이어지지 않는다),
// 소설·웹툰·만화 폴더의 내장 작품 구성은 이 설정과 별개다.
// 문서별 시작 글은 { "contents": { "02 유저노트": "..." } } 로 덧붙인다(설정 파일을 직접 고친다). 적힌 문서는 기본 분류 줄 없이 그 글로 시작한다.
// (electron/fileSystem.js 의 FOLDER_SCAFFOLD_FILE_NAME 과 같은 이름이어야 하며 시험이 확인한다.)
export const FOLDER_SCAFFOLD_FILE = '.wikidesk-folder-scaffold.json'

// 입력칸의 글(한 줄에 문서 이름 하나)을 문서 이름 목록으로. 양옆 공백과 `.md` 확장자는 지우고, 빈 줄과 똑같은 이름
// (대소문자 무시, 디스크가 대소문자를 구별하지 않으므로)은 버린다. 순서는 적은 그대로 둔다.
export function parseScaffoldInput(text) {
  const names = []
  const seen = new Set()
  for (const line of String(text ?? '').split(/[\n\r]+/)) {
    const name = line.trim().replace(/\.md$/i, '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

// 목록을 입력칸에 보여 줄 글로(parseScaffoldInput 의 반대): 한 줄에 하나씩.
export function formatScaffoldLines(files) {
  return (files ?? []).join('\n')
}
