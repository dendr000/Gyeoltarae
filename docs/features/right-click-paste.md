# 우클릭 붙여넣기

글 입력칸에서 마우스 오른쪽 단추를 누르면 메뉴 없이 클립보드의 글을 바로 붙여넣는다. 데스크톱 앱에서만 동작한다. 메뉴 **설정 > 우클릭 붙여넣기**로 켜고 끈다(기본 켜짐, `config.json` 의 `rightClickPaste`). 끄면 입력칸에서 우클릭해도 붙지 않는다.

## 용어 (초보자용)

| 용어 | 뜻 |
|---|---|
| 클립보드 | 복사한 글이 잠시 담겨 있는 곳 |
| 글 입력칸 | 글자를 칠 수 있는 칸. 본문 편집칸, 표 편집기의 칸, 이름 입력창, 검색·찾기·바꾸기 칸 |

## 동작

- `Ctrl+V` 와 같은 방식으로 붙는다. 수천 줄도 바로 붙는다.
- 우클릭한 자리에 커서를 두고 붙여넣는다.
- 글을 선택한 채 선택한 글 위에서 우클릭하면 선택한 글이 바뀐다.
- `Ctrl+Z` 로 되돌릴 수 있다.
- 한 줄짜리 칸에는 줄바꿈을 공백으로 바꿔 넣는다. 복사한 글이 줄바꿈뿐이면 아무것도 바뀌지 않는다.
- 붙는 칸은 단추를 **누른** 칸이다. 누른 뒤 다른 곳으로 끌고 가서 떼면 붙지 않는다.
- 표 편집기에서 여러 칸을 고르고 **그 범위 안**을 우클릭하면 엑셀에서 복사한 칸이 여러 칸에 나눠 붙는다. 범위 밖의 칸을 누르면 그 칸에만 붙는다.
- 영역 확대창([magnifier.md](magnifier.md)) 안에서도 누른 자리에 붙는다.
- 클립보드에 글이 없으면(그림만 있는 경우 등) 아무것도 바뀌지 않는다.

## 동작하지 않는 곳

- 입력칸이 아닌 곳: 파일 트리·이미지 목록 같은 기존 우클릭 메뉴는 그대로다.
- 편집창 왼쪽의 줄 번호 여백.
- 읽기 전용 칸, 체크박스·색 고르기·숫자 전용 칸.
- 키보드의 메뉴 키나 `Shift+F10`.
- 폰 브라우저 접속: 길게 누르면 폰의 원래 메뉴가 뜬다.

## 구조

| 파일 | 역할 |
|---|---|
| `src/lib/rightClickPaste.js` | 누른 칸 기억, 붙일지 판단 (`installRightClickPaste`) |
| `src/main.jsx` | 화면 시작 때 한 번 설치 |
| `electron/preload.cjs`, `electron/main.js` | 붙여넣기 통로 `clipboard:paste` (`webContents.paste()`. 폰에는 열지 않는다) |
| `shared/clipboardPaste.js` | 붙일 만한 글이 있는지 판단 |
| `src/components/TableEditorModal.jsx` | 고른 범위 안의 우클릭(여러 칸에 나눠 붙이기) |
| `tests/editor/cases.js` 의 "우클릭:" 항목(진짜 마우스), `tests/lib/rightClickPaste.test.js`, `tests/lib/clipboardPaste.test.js`, `tests/electron/rightClickPasteWiring.test.js` | 시험 |

화면 쪽에서 우클릭을 따로 쓰고 싶으면 `mousedown` 에서 `preventDefault()` 를 부른다. 그러면 이 기능은 그 누름을 건너뛴다(줄 번호 여백과 표의 고른 범위가 이렇게 한다).
