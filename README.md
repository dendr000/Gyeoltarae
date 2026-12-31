# 결타래

나무위키 스타일 커스텀 문법으로 세계관·설정을 정리하는 로컬 위키/메모 데스크톱 앱 (Electron + React).
아래아한글처럼 로컬 파일(.md)에 직접 저장하며, 서버나 계정 없이 오프라인으로 동작합니다.

> 예전 이름은 WikiDesk였습니다. 워크스페이스 안 내부 폴더명(`.wikidesk-data` 등)과 로컬 설정
> 저장 위치는 기존 사용자의 데이터가 끊기지 않도록 일부러 그대로 두었습니다.

## 개발 실행

```bash
npm install
npm run electron:dev
```

렌더러(React UI)만 브라우저에서 미리 보려면:

```bash
npm run dev
```

이 경우 실제 파일시스템 대신 `src/lib/mockApi.js`의 예시 데이터로 동작합니다.

## 테스트

```bash
npm test
```

파서, 파일 이동·이름 변경, 작품 폴더 스캐폴드, 탭 동작, 저장과 폰 접속 규칙 등을 확인하는 자동 테스트가 돕니다(보통 1분 안쪽, 다른 프로그램이 디스크를 많이 쓰면 더 걸림). 화면 모양과 Electron 창 동작은 포함하지 않습니다.
자세한 내용은 [`docs/features/automated-tests.md`](docs/features/automated-tests.md) 참고.

## exe 빌드

이 프로젝트가 개발된 PC에서는 `electron-builder`가 Windows 환경 이슈(`EPERM: rename win-unpacked.tmp`)로
막혀서 `@electron/packager` 기반 스크립트를 기본으로 씁니다. 다른 PC에서는 `dist:win`이 될 수도 있습니다.

```bash
npm run dist:win:packager   # 권장 — release-packager\Gyeoltarae-win32-x64\Gyeoltarae.exe 생성 + 루트에 바로가기(결타래.lnk) 자동 생성
npm run dist:win            # electron-builder (nsis 설치파일 + portable) — 환경에 따라 실패할 수 있음
```

**다른 사람에게 줄 때**는 `release-packager\Gyeoltarae-win32-x64` 폴더 **전체**를 zip 으로 묶어 줍니다(exe 하나만으로는 실행되지 않음).
받는 사람은 압축을 풀고 `Gyeoltarae.exe` 를 실행하면 됩니다. 폴더에는 계획서(docs)·임시 메모가 들어가지 않고, 라이선스와
D2Coding 글꼴 파일(`fonts\`)이 exe 옆에 함께 들어갑니다. 빌드는 끝나면 `app.asar` 안을 스스로 점검합니다.
자세히: [`docs/features/distribution.md`](docs/features/distribution.md)

`build/icon.ico`는 저장소에 커밋돼 있어 평소엔 손댈 필요 없습니다. `build/icon.svg`를 고친 경우에만 다시 만듭니다:

```bash
node node_modules/electron/cli.js scripts/make-icon.cjs
```

자세한 내용(아이콘·AppUserModelID)은 [`docs/features/app-icon-taskbar.md`](docs/features/app-icon-taskbar.md) 참고.

## 문법

**진짜 나무위키 문법** (그대로 복사해서 namu.wiki에 붙여넣어도 대부분 동작):

| 문법 | 결과 |
|---|---|
| `=제목=` ~ `======제목======` | 제목 1~6단계 — 뷰어에서 제목을 누르면 그 아래 문단이 접힘/펼침(`==# 제목 #==` 은 처음부터 접힘, [`docs/features/section-fold.md`](docs/features/section-fold.md)). 제목 오른쪽에 나무위키처럼 `[편집]` 링크가 자동으로 붙음. 실제 나무위키처럼 별도 편집 페이지로 가는 게 아니라(결타래는 문서 전체가 하나의 편집창이라 그런 개념이 없음), 편집창이 보이는 모드로 전환되고 그 제목 위치로 커서가 이동함 |
| `'''굵게'''` / `''기울임''` | 굵게 / 기울임 |
| `__밑줄__` / `~~취소선~~` | 밑줄 / 취소선 |
| `^^위첨자^^` / `,,아래첨자,,` | 위·아래 첨자 |
| `{{{+1 텍스트}}}` ~ `{{{+5}}}` / `{{{-1}}}` ~ `{{{-5}}}` | 글자 크기 |
| `{{{#색상 텍스트}}}` | 글자 색 (`{{{#e91e63 ...}}}`, `{{{#red ...}}}`) |
| `[* 각주 내용]` | 자동 번호 매김 각주 — 번호를 누르면 각주 목록으로 이동, 목록의 "↩"를 누르면 원래 위치로 돌아감 |
| `[pagecount]` | 지금 워크스페이스의 문서 수(숫자로 바뀜). 나무위키는 사이트 전체 문서 수이고, 인자 형태 `[pagecount(분류:...)]` 는 지원하지 않음 |
| `[br]` | 명시적 줄바꿈 — 문단이나 각주 안에서 그냥 줄바꿈을 쳐서는 반영이 안 될 때 씀 |
| `* 항목` / `1. 항목` | 목록 — 하위 항목은 들여써서 만듦(`* 첫째` 아래 ` * 둘째`, `  * 셋째` — 공백 1·2·4칸이나 탭 모두 가능, 번호 목록도 같음). 별을 겹쳐 쓰는 예전 방식(`**`, `***`)도 그대로 됨. 항목 다음 줄에 다른 문법 없이 텍스트만 오면(빈 줄로 끊기 전까지) 그 항목이 계속되는 걸로 봄(줄바꿈 이어쓰기). 항목 바로 아래(빈 줄 없이)에 코드블록을 쓰면 그 항목 안에 들어가고 목록은 끊기지 않고 이어짐. 자세히: `docs/features/list-and-rule-syntax.md` |
| `> 인용` (중첩 `>>`) | 인용/들여쓰기 |
| `||칸||칸||` + `<-2>`(가로병합) `<|2>`(세로병합) `<:>``<(>``<)>`(정렬) `<bgcolor=#fff>` `<nopad>`(셀 안쪽 여백 제거) | 표 |
| `<table align=left>` / `<table align=right>` | 표를 진짜로 띄움(CSS `float`) — 이후 내용이 표 옆으로 흘러 들어감. 멈추려면 `[clearfix]`. `align=center`는 그냥 가운데 정렬(float 아님) |
| `|표 제목|` (표 바로 위/아래 줄) | 표 캡션 |
| ` ```언어 ` ... ` ``` ` (여는 줄·닫는 줄에 백틱 3개) | 코드블록 — 마크다운과 같은 방식. 언어는 생략 가능, 안의 위키 문법은 해석되지 않음. 언어를 쓰면(`MySQL`, `oracle`, `자바스크립트`, `C++` 등 — 대소문자·한글 이름 무관) 키워드·문자열·숫자·주석에 색이 입혀짐. 윗줄 오른쪽 **복사** 버튼으로 본문만 복사(아래 두 코드블록도 동일). 에디터에서 백틱 3개를 치면 닫는 ``` 줄이 자동으로 들어가고, 언어가 적힌 코드블록 안에서는 "타이핑 중 추천 팝업" 설정이 꺼져 있어도 상용구 추천이 자동으로 켜짐(블록 밖에서는 다시 설정을 따름). 자세히: `docs/features/code-block.md` |
| `{{{ 코드 }}}` | 코드블록 |
| `{{{#!syntax 언어}}}` | 코드블록 + 언어 이름 표시 + 색 강조 (위 ``` 와 같은 언어 이름 규칙) |
| `{{{#!folding 제목 ... }}}` | 접기/펼치기 |
| `---` ~ `-------` (대시 3~7개) | 구분선 — 3개와 4개는 가장 얇은 선이고, 5·6·7개로 굵기 4단계 |
| `[목차]` | 자동 목차 |
| `[clearfix]` | `<table align=left\|right>`로 띄운 표 옆으로 내용이 계속 흘러 들어가는 것을 멈춤 |
| `## 코멘트` / `##@ 코멘트` | 편집기 전용 숨김 노트 — 원문(에디터)에는 남지만 렌더링에는 전혀 안 나타남 |
| `[anchor(이름)]`, `[[#이름]]`, `[[문서명#이름]]` | 문서 내/문서 간 특정 위치로 이동 — `[[#제목]]`/`[[문서명#제목]]`은 그 문서의 실제 제목 텍스트와 매칭되고, 제목이 아닌 임의 지점을 가리키려면 먼저 `[anchor(이름)]`으로 이름표를 붙여두면 됨 |
| `[[문서명(폴더명)]]` | 이름이 같은 문서가 여럿일 때 그 폴더의 문서로 바로 연결(나무위키 동음이의 표기처럼). 사이드바 문서를 Shift+클릭하면 이 링크 글이 복사됨, [`docs/features/copy-doc-link.md`](docs/features/copy-doc-link.md) |
| `[[문서명]]` / `[[문서명\|표시명]]` | 위키링크 — 클릭하면 그 문서로 이동. 문서가 없으면 점선으로 표시되고 클릭 시 그 이름으로 새 문서를 만듦(지금 문서와 같은 폴더에). 같은 이름(또는 번호를 뗀 이름, 또는 별칭)의 문서가 여러 개면 점선 밑줄로 표시되고 클릭 시 고를 수 있음. "0891 치고마"처럼 이름 앞에 순서 번호가 붙은 문서는 번호 없이 `[[치고마]]`라고만 써도 찾아지고, 그 문서 자체가 없어도 다른 문서 안에 `[[별칭:치고마]]`가 선언돼 있으면 그 문서로 연결됨(나무위키처럼 진화 전 단계용 빈 문서를 따로 안 만들어도 됨). 두 경우 모두 `]]`를 입력하는 순간(또는 그 안에서 Enter를 눌러도 — 줄바꿈 대신 `]]` 밖으로 나가며 바로 실행됨) 실제 파일명으로 자동 치환되고, 직접 `\|표시명`을 안 썼다면 번호 없는 깔끔한 이름이 표시명으로 자동으로 붙음(`[[치고마]]` 또는 `[[우라오스]]` 모두 → `[[0892 우라오스\|우라오스]]`) (역링크는 아직 미구현, 2차 예정) |
| `[[분류:이름]]` / `[[분류:이름\|출력명]]` | 분류 지정 — 문서 맨 아래 분류 배지로 모이고, 분류 페이지(상위/하위 분류 + 문서 목록)는 워크스페이스 트리와 분리된 전용 "분류" 공간(`.wikidesk-categories`)에 저장됨. `\|출력명`을 붙이면 배지에 보이는 글자만 바뀌고 분류 자체는 그대로 `이름` 기준 |
| `{{{#!wiki style="..."}}}` | 자유 스타일 박스 (그라데이션/그림자/테두리 등) — 안전한 CSS 속성만 허용하는 화이트리스트로 필터링됨. `lang="ko/ja/zh"`(언어 지정), `tag="span"`(줄바꿈 없는 인라인 박스로), `class="이름"`(아래 `{{{#!style}}}`로 선언해 둔 클래스 재사용) 속성도 함께 쓸 수 있음 |
| `{{{#!style\n.이름 { 속성: 값; }\n}}}` | 재사용 가능한 CSS 클래스 선언 — 문서 어디에 적어도 되고, 위 `{{{#!wiki class="이름"}}}`이나 표의 `<rowclass=이름>`/`<tableclass=이름>`으로 불러다 씀. 선택자는 `.클래스이름` 형태만 허용(다른 선택자는 조용히 무시됨), 다른 문서로 새 나가지 않도록 이 문서 안에서만 적용됨 |
| `{{틀:이름}}` / `{{틀:이름\|매개변수=값}}` / `[include(이름)]` / `[include(이름, 매개변수=값)]` | 틀 호출 — 이름=값·위치 인자 모두 지원, `[include(틀:이름, ...)]`처럼 이름에 `틀:` 접두사가 붙어있어도 인식(실제 나무위키 문서를 그대로 복사해오면 흔함). 표처럼 블록 요소가 있는 틀은 그 줄에 단독으로 호출해야 함(한 줄 안에서 다른 텍스트와 섞어 쓰면 첫 줄만 그 텍스트에 붙어버림 — 실제 나무위키와 동일). 틀 문서 자체는 워크스페이스 트리와 분리된 전용 "틀" 공간(`.wikidesk-templates`)에 저장됨. 단, `[include(...)]`는 실제 나무위키와 달리 임의 문서가 아니라 틀 공간만 대상으로 함 |
| `@매개변수@` / `@매개변수=기본값@` (틀 문서 안) | 실제 나무위키 틀 매개변수 문법. 값을 아예 안 넘기면 기본값, 빈 문자열로 넘기면(`이름=,`) 빈 문자열(기본값 아님) — `{{{매개변수}}}`/`{{{매개변수\|기본값}}}`도 하위 호환으로 계속 지원 |
| `{{{#!if 조건식 \n 내용 \n }}}` (틀 문서 안) | 조건부 블록(실제 나무위키 문법) — 조건식이 참(에 준하는 값 포함)이면 내용이 나옴. 지원: 대입(`=`, `;`로 여러 문장 연결), 비교(`== != < <= > >=`), 논리(`&& \|\| !`), 산술(`+ - * / %`), 단항(`! - +`), 삼항(`?:`), 소괄호, `this.매개변수`. 미지원: `**`, 증감연산, 비트연산, 문자열 메서드, 전역 함수, 배열·객체, `<rowif>`, 복합 대입 — 쓰이면 그 블록만 조용히 숨겨짐 |

**결타래 전용 확장** (나무위키에 붙여넣으면 문자 그대로 깨져 보임 — 이 앱에서만 쓸 문서라면 OK):

| 문법 | 결과 |
|---|---|
| `**굵게**` / `*기울임*` | 마크다운 스타일 강조 (`'''`/`''`의 별칭) |
| `--취소선--` | 취소선 (`~~~~`의 별칭) |
| `||=헤더=||` | 표 헤더 셀(`<th>`) 지정 — 표 편집기의 "헤더 행" 옵션은 이 대신 실제 나무위키 문법(`'''굵게'''`)으로 저장됨 |
| `[[자료:유형/이름]]` (그 줄에 단독으로) | 기술·특성처럼 재사용할 데이터를 정보 카드로 불러옴 — 나무위키 틀(`{{틀:...}}`)과 달리 결타래 전용 문법. 데이터 자체는 `필드: 값` 형식으로 워크스페이스 트리와 분리된 "자료" 공간(`.wikidesk-data`)에 저장됨 |
| `[[별칭:이름]]` | 검색 전용 별칭(예: "치고마"를 그 최종 진화형인 "우라오스" 문서의 별칭으로) — 화면엔 안 보이고, 제목·내용 검색에서 이 이름으로 찾으면 이 문서가 나옴. 나무위키의 `#redirect`처럼 별도 문서로 이동하는 게 아니라 항상 이 원본 문서를 계속 편집하게 됨 |
| `[[파일:이름]]` / `[[파일:이름\|너비]]` (그 줄에 단독으로) | 등록해 둔 이미지를 실제로 그려줌(너비는 `300px`/`50%`처럼 안전한 길이 값만 허용, 생략하면 원본 크기). 사이드바 "이미지" 공간의 "+"나 에디터 툴바의 "이미지" 버튼으로 실제 파일을 먼저 가져와야 함(분류/자료처럼 이름만 미리 적어두는 방식이 아님) — 이미지 자체는 워크스페이스 트리와 분리된 "이미지" 공간(`.wikidesk-images`)에 저장됨. `\|link=문서명`(또는 `\|link=문서명#제목`)을 추가하면 클릭 시 그 문서(그리고 필요하면 특정 위치까지)로 이동하는 링크가 됨 — 너비와 순서 상관없이 같이 쓸 수 있음(`\|300px\|link=문서명`) |
| 색상을 쓰는 자리에 `색1,색2` (예: `<bgcolor=색1,색2>`, `{{{#!wiki style="color:색1,색2"}}}`) | 라이트/다크 모드별로 다른 색 지정 — CSS `light-dark()`로 렌더링되어 지금 화면 테마에 맞는 쪽이 자동으로 적용됨. `{{{#글자색,#배경색 텍스트}}}`처럼 쉼표가 이미 다른 뜻(글자색,배경색)으로 쓰이는 자리는 예외 |

줄 전체가 `#태그1 #태그2` 형태면 태그 pill로 표시 (나무위키에는 없는 결타래 자체 기능).

**의도적으로 제외한 문법**: `#redirect` — 실제 위키 서버의 문서 이동/리다이렉트 기능이라 로컬 단일
파일 구조와 안 맞음(대신 검색 전용 별칭이 필요하면 위 `[[별칭:이름]]` 참고). `[math(...)]`, `[youtube(...)]`, `[ruby(...)]`, `[age(...)]`, `[dday(...)]`
매크로 — 필요하면 개별로 추가 가능.

## 따옴표 표시

뷰어(왼쪽 렌더링 화면)는 글 속의 곧은 따옴표(`'` `"`)를 열림/닫힘이 구분되는 둥근 따옴표(‘ ’ “ ”)로 바꿔 보여 줍니다
(`"안녕"` → “안녕”, `it's` → it’s). 원문과 편집창은 그대로이고, 코드블록·인라인 코드·태그 속성은 바꾸지 않습니다.
이유와 규칙, 한계: [`docs/features/smart-quotes.md`](docs/features/smart-quotes.md).
- **뷰어의 연속 공백 보존**: 편집창에서 2칸 이상 띄운 공백이 뷰어에서도 그 칸 수 그대로 보임(코드블록·표 제외, 복사하면 일반 공백).
  [`docs/features/viewer-spaces.md`](docs/features/viewer-spaces.md)

## 글양식 (새 문서 기본 양식)

틀과는 별개 개념. "+ 새 문서"로 문서를 만들 때 기존 틀 문서 중 하나를 골라 그 내용을 **한 번만 복사**해서
시작할 수 있음(매개변수는 기본값으로 채워짐). `{{틀:이름}}` 호출처럼 계속 연결되어 있는 게 아니라 그
순간의 내용을 그대로 가져오는 것이라, 이후 자유롭게 고쳐 써도 원본 틀에는 영향이 없음. 실제
MediaWiki 계열 위키에서 템플릿 문서를 `{{subst:틀}}`로 한 번만 복사해 쓰는 것과 같은 방식으로, 별도
저장 공간 없이 기존 틀 문서를 재사용함.

**폴더별 기본 내용(= 폴더 기본 틀)**: 폴더 우클릭 "기본 틀 설정…"으로 글양식(틀)을 지정해 두면 그 폴더(와 아래 폴더)에서 새 문서를
만들 때 자동으로 채워 넣음. 예전에 코드에 내장돼 있던 따즈아 `01 올인원`·`02 배워서` 폴더의 내용도 이제 틀(`따즈아 01 올인원 DBMS`,
`따즈아 02 배워서 바로 써먹는 DBMS`)로 옮겨져 있음. 직접 고른 글양식이 있으면 글양식이 우선이고, 파일을 끌어다 놓아 가져온 문서에는
적용되지 않음. 자세히: [`docs/features/folder-default-template.md`](docs/features/folder-default-template.md).
(옛 내장 방식 기록: [`docs/features/folder-doc-template.md`](docs/features/folder-doc-template.md))

**폴더별 자동 분류**: 폴더를 우클릭 → "자동 분류 설정…"에서 "읽어들일 글자"(예: `DBMS`, `외래키>DBMS/외래키` — 한 줄에 하나, Ctrl+Enter 로 저장)를
적어 두면, 그 폴더 아래에서 새 문서를 만들 때 아래 폴더 이름과 문서 이름에서 그 글자를 찾아 비어 있는 `[[분류:]]` 칸에
`[[분류:글자]]` 로 자동으로 넣음. `글자>분류이름` 으로 적으면 분류를 다른 이름으로 넣음(예: 폴더 `01 올인원 DBMS!! …`, 문서
`04 외래키와 Join` → `ddazua`, `DBMS`, `DBMS/외래키`).
어느 폴더에든 설정할 수 있고 비우면 해제됨. 설정은 그 폴더 안의 숨김 파일에 저장되어 폴더를 옮겨도 따라감. 자세히:
[`docs/features/auto-category.md`](docs/features/auto-category.md).

**파일 트리의 숫자 배지**: 문서뿐 아니라 폴더도 이름이 `01 이름`처럼 숫자+공백으로 시작하면 숫자가 이름 옆에 따로
배지로 보임(`docs/features/folder-number-badge.md`).

## 편집 화면 (탭 · 찾기)

- **탭**: 사이드바/위키링크/`[편집]` 등 어떤 경로로 문서를 열어도 브라우저 탭처럼 위쪽에
  쌓임 — 같은 문서를 다시 열면 새 탭 대신 기존 탭으로 전환됨. 탭을 벗어나기 직전 그 탭에
  아직 디스크에 안 써진 변경이 있으면 즉시 저장해 두고 넘어가므로 빠르게 전환해도 내용이
  사라지지 않음. ×로 개별 탭 닫기. 앱을 다시 켜면 열어 둔 탭이 되살아남(메뉴 "설정"에서 끌 수 있음)
- **찾기(Ctrl+F) / 찾아 바꾸기(Ctrl+Shift+F)**: 지금 열린 문서 안에서만 찾음(사이드바의
  "제목·내용 검색"은 워크스페이스 전체를 뒤지는 전역 검색이라 별개). 다음/이전은
  Enter/Shift+Enter로도 가능
- **Shift+더블클릭**: 뷰어(왼쪽 렌더링 결과)에서 단어를 Shift+더블클릭하면 에디터의 그
  위치로 커서가 이동 — 가장 가까운 앞쪽 제목부터 그 단어를 원문에서 찾아가는 방식이라
  완벽하진 않음(같은 구간에 같은 단어가 여러 번 있으면 첫 번째로 감)
- **Ctrl+/ (코드블록 안)**: 현재 줄(여러 줄을 선택했으면 그 줄들)을 주석 처리/해제 — 코드블록의 언어에 맞는 기호(`--`, `//`, `#` 등)를
  씀. 자세히: [`docs/features/code-block.md`](docs/features/code-block.md)
- **목록·번호 목록·인용·들여쓰기 이어쓰기**: `* 항목`, `1. 항목`, `> 인용` 줄 끝에서 Enter 하면 아래 줄에 `* `, 다음 번호(`2. `), `> ` 가 이어서 생기고, 표시 없이 들여쓴 줄(`    내용`)에서 Enter 하면 같은 들여쓰기가 이어짐(코드블록 안에서도, 단 코드블록에서는 들여쓰기만). 표시(또는 들여쓰기)만 있는 빈 줄에서 Enter 하면 이어쓰기가 끝남.
  [`docs/features/editor-line-keys.md`](docs/features/editor-line-keys.md)
- **편집·코드 글꼴**: D2Coding 글꼴 파일이 앱에 들어 있어서 어느 PC 에서나 한글이 영문 2칸 폭으로 보이고(열 맞춤), 헤더의 "글꼴" 단추에서 다른 고정폭 글꼴로 바꿀 수 있음(설치된 글꼴만, 직접 입력 가능). 라이선스(OFL 1.1)는 `THIRD_PARTY_NOTICES.md`.
  [`docs/features/mono-font.md`](docs/features/mono-font.md)
- **기본 화면 모드**: 앱을 켜면 편집 모드로 시작(모드는 저장하지 않음). 아직 페이지가 없는 분류·자료·틀을 열면 "만들기" 단추가 보이도록 자동으로 듀얼로 바뀜. [`docs/features/mode-shortcuts.md`](docs/features/mode-shortcuts.md)
- **Ctrl+E / Ctrl+1·2·3 (화면 모드)**: Ctrl+E 는 뷰어 <-> 편집(듀얼 제외), Ctrl+1/2/3 은 뷰어/듀얼/편집으로 바로 이동. 창(모달)이 떠 있으면 무시. [`docs/features/mode-shortcuts.md`](docs/features/mode-shortcuts.md)
- **Ctrl+` (줄 이름순 정렬)**: 편집 모드에서 선택한 줄들을 이름순(숫자 < 한글 < 영문)으로 정렬(항상 오름차순). 메뉴 설정에서 "정렬 뒤집기"를 켜면 다시 눌러 내림차순. 코드블록 여는·닫는 줄이 들어 있으면 하지 않음. [`docs/features/line-sort.md`](docs/features/line-sort.md)
- **타자기 스크롤**: 메뉴 "설정" > "타자기 스크롤"에서 편집창 세로 5등분 구역을 고르면 글 쓰는 줄이 그 구역 한가운데에 머물도록 자동 스크롤(기본 끔, 30만 자 넘는 글에서는 동작 안 함). [`docs/features/typewriter-scroll.md`](docs/features/typewriter-scroll.md)
- **제목 강조 끄기**: 메뉴 "설정" > "제목 강조"를 끄면 편집 모드에서 제목 줄에 배경이 입혀지지 않음(기본 켜짐). 코드블록 안의 줄은 제목 모양이어도 강조하지 않고, 필요한 줄만 줄 여백의 점으로 직접 켜고 끔. [`docs/features/editor-gutter.md`](docs/features/editor-gutter.md)
- **돋보기**: 마우스 휠(가운데 버튼)을 한 번 누르면 마우스 위치를 중심으로 둥근 돋보기가 떠서 그 둘레를 키워 보이고, 한 번 더 누르거나 Esc 를 누르면 꺼짐. 휠을 누른 채 끌어 영역을 고르면 그 영역이 창 한가운데에 크게 뜨고, 그 안에서도 클릭·마우스 오버·글 입력이 됨. 켜진 동안 휠을 굴리면 확대·축소(1.5~8배)되고, 돋보기 안에서도 클릭·마우스 오버·입력이 그대로 되며 팝업·메뉴 글자도 키워 보임. 크기는 메뉴 "설정" > "돋보기 크기"(작게·보통·크게·아주 크게). [`docs/features/magnifier.md`](docs/features/magnifier.md)
- **글자 수 표시**: 편집·뷰어 아래 표시줄에 맨 오른쪽에 문서 전체 글자 수(줄바꿈 제외, 공백·특수문자·한자 모두 1자)가, 드래그해서 고른 글자 수는 그 왼쪽에 보임. 메뉴 "설정" > "줄바꿈 포함 글자 수"를 켜면 드래그 글자 수에 줄바꿈도 1자로 셈(기본 꺼짐). [`docs/features/char-count.md`](docs/features/char-count.md)
- **단축키 설정**: 메뉴 "설정" > "단축키…" 에서 줄 이동·복제·정렬, 탭 이동, 새 문서, 사이드바, 화면 모드 전환 키를 바꾸고 없애고 기본값으로 되돌림(Ctrl·Alt 필요, 이미 쓰는 키는 지정 불가, 겹치면 확인). [`docs/features/shortcut-settings.md`](docs/features/shortcut-settings.md)
- **Alt+↑/↓ (줄 이동)**: 편집 모드에서 현재 줄(여러 줄 선택 시 선택에 걸친 줄 전체)을 위·아래 줄과 자리를 바꿈. VS Code 의 줄 이동과 같음. [`docs/features/line-move.md`](docs/features/line-move.md)
- **탭 순서 바꾸기**: Ctrl+Alt+← / → 로 지금 열린 탭을 한 칸씩 옮김(글 쓰는 중에도 됨, Alt+← / → 만은 편집기의 줄 처음/끝 이동 그대로). 탭을 마우스로 누른 채 ← / → 를 눌러도 그 탭이 옮겨 감. [`docs/features/tab-reorder.md`](docs/features/tab-reorder.md)
- **Ctrl+N (새 문서)**: 지금 열린 문서가 있는 폴더에 새 문서 만들기 창을 띄움(열린 문서가 없으면 작업 폴더). 폴더별 "새 문서" 단추와 같은 창이고, 다른 창이 떠 있으면 무시함. [`docs/features/new-doc-shortcut.md`](docs/features/new-doc-shortcut.md)
- **숫자패드 Enter 로 [br] 입력**: 문서 편집 모드에서 숫자패드 Enter 를 누르면 커서 자리에 `[br]` 이 들어감(그냥 Enter·Shift+Enter·Alt+Enter 는 그대로, 노트북의 Fn+Enter 는 키보드에 따라 됨). [`docs/features/br-shortcut.md`](docs/features/br-shortcut.md)
- **모바일 접속**: 설정 > 모바일 접속…에서 같은 와이파이의 폰 브라우저로 문서 읽기·검색(읽기 전용, 토큰). [`docs/features/mobile-read.md`](docs/features/mobile-read.md)
- **링크 점검**: 편집 > 링크 점검으로 작업 폴더 전체의 깨진 `[[링크]]`를 모아 보고 그 자리로 이동. [`docs/features/link-check.md`](docs/features/link-check.md)
- **링크 갱신**: 문서·폴더 이름을 바꾸거나 옮길 때 그 문서를 가리키는 `[[링크]]`를 확인 후 함께 고침. [`docs/features/link-update.md`](docs/features/link-update.md)
- **바깥 연결 차단**: 앱 창은 앱 화면만 보여 줌. 다른 웹 페이지·파일로 넘어가거나 새 창을 여는 것, 문서에 섞인 스크립트가 실행되는 것을 막음. [`docs/features/screen-security.md`](docs/features/screen-security.md)
- **안전한 저장**: 저장하다 전원이 나가도 원래 파일이 온전함. [`docs/features/whole-file-save.md`](docs/features/whole-file-save.md)
- **밖에서 바뀐 문서**: 다른 창이나 편집기에서 바뀐 문서를 다시 읽고, 고치던 중이면 덮기 전에 물음. [`docs/features/outside-change.md`](docs/features/outside-change.md)
- **문서 기록**: 저장할 때마다 덮어쓰기 직전의 옛 글을 남기고(문서마다 최근 50개) 메뉴 "편집 > 문서 기록"에서 보고 되돌림. [`docs/features/doc-history.md`](docs/features/doc-history.md)
- **시작 시 탭 복원**: 앱을 켜면 지난번에 열어 둔 문서 탭과 보던 탭을 되살림(메뉴 "설정"에서 끌 수 있음, 기본 켜짐). [`docs/features/restore-tabs.md`](docs/features/restore-tabs.md)
- **설정 메뉴**: 창 맨 위 메뉴의 "설정"에서 "정렬 뒤집기"를 켜고 끔(기본 꺼짐 = 항상 오름차순)과 "타자기 스크롤"을 고름. [`docs/features/settings-menu.md`](docs/features/settings-menu.md)
- **Ctrl+Shift+` (묶음 정렬)**: 선택한 줄들을 묶음(맨 윗줄 + 딸린 들여쓴 줄) 단위로 이름순 정렬. `* 항목`·`1. 항목`·들여쓰기·빈 줄로 묶음을 나누고, 번호 목록은 번호를 제자리에 둠. [`docs/features/block-sort.md`](docs/features/block-sort.md)
- **이름에 못 쓰는 글자**: 문서·폴더 이름에 `:` `/` `?` 등을 써도 결타래 안에서는 쓴 그대로 보임(디스크에는 `：` `／` `？` 같은 전각 글자로 저장, 예전에는 `_` 로 바뀜). [`docs/features/file-name-chars.md`](docs/features/file-name-chars.md)
- **음악(mp3) 재생**: 사이드바 "음악" 공간에 mp3 를 넣고 `[[파일:이름]]` 이라고 적으면 재생 막대가 나옴. 다른 탭이나 편집 모드로 가도 이어지고(맨 아래 줄의 막대나 Ctrl+Alt+P 로 멈춤) 폰에서도 재생됨. 한 곡 반복·문서 연속·전체 반복을 고를 수 있고, `[[파일:이름|반복]]` 은 그 곡만 반복함. 도구 모음의 "재생목록" 단추로 원하는 곡만 묶을 수 있음(`{{{#!재생목록 제목 | 반복`). [`docs/features/audio.md`](docs/features/audio.md)
- **우클릭 붙여넣기**: 글 입력칸에서 우클릭하면 메뉴 없이 바로 붙여넣음(메뉴 "설정"에서 켜고 끔). [`docs/features/right-click-paste.md`](docs/features/right-click-paste.md)
- **마우스 옆 단추로 실행 취소**: 뒤로 단추는 실행 취소, 앞으로 단추는 다시 실행. 메뉴 "설정"에서 켜고 끔. [`docs/features/mouse-undo.md`](docs/features/mouse-undo.md)
- **드래그 복사**: 읽기 화면에서 마우스로 글을 고르면 바로 복사됨. 메뉴 "설정"에서 끔·읽기 화면만·편집창까지 중에 고름. [`docs/features/drag-copy.md`](docs/features/drag-copy.md)
- **이미지 이름 바꾸기·우클릭 메뉴**: 이미지 영역의 이미지를 우클릭하면 문서에 넣기(클립보드 없이 커서 자리에)·문법 복사·이름 바꾸기·삭제 메뉴가 뜸. 이름을 바꾸면 문서에 이미 쓴 `[[파일:옛이름]]` 도 같이 바뀜. [`docs/features/image-rename.md`](docs/features/image-rename.md)
- **수식 표시**: 모든 문서에서 `\(\sigma ^{2}\)`·`\(x_{i}\)` 처럼 쓰면 뷰어에서 진짜 수식으로 그려짐(`\[ \]`·`$$ $$` 는 큰 수식, 코드블록 안은 제외, 인터넷 불필요). [`docs/features/math-formula.md`](docs/features/math-formula.md)
- **새 폴더 구성**: 폴더 우클릭 "새 폴더 구성 설정…"에서 문서 이름 목록을 정해 두면 그 폴더 안에 하위 폴더를 만들 때 그 문서들이 자동으로 만들어짐. [`docs/features/folder-scaffold.md`](docs/features/folder-scaffold.md)
- **인물 표 보기**: 헤더의 "인물 표" 단추로 등장인물 문서의 `= 이름 =` 블록을 표(이름·소속·특기 등 속성·회차·비고)로 모아 검색·값 칩·회차 범위로 거르고 정렬하며, 행을 누르면 그 인물로 이동하고, 거른 결과를 위키 표로 복사할 수 있음(문서는 바뀌지 않음). [`docs/features/character-table.md`](docs/features/character-table.md)
- **각주 색 구분·각주 편집 상자**: 메뉴 "설정" > "각주 색"으로 끌 수 있고(기본 켜짐), 편집 모드에서 각주(`[* 내용]`)마다 색을 칠해 구별하고(`[br]` 은 더 진하게), 각주 안에서 Alt+E(또는 뜨는 "각주 편집" 단추)를 누르면 그 각주만 여러 줄 상자에서 고쳐 적용(Ctrl+Enter)할 수 있음. [`docs/features/footnote-editor.md`](docs/features/footnote-editor.md)
- **본문 문법 검수 결과**: 글 속 코드(`{{{ }}}`·`` `백틱` ``)가 고정폭으로 보이고 안의 `*`·`__` 가 꾸밈으로 바뀌지 않으며, 표 칸의 글자색(`<color=>`·`<rowcolor=>`·`<colcolor=>`)과 번호 목록 시작 번호를 읽고, 제목 번호·목차·`[[A&B]]` 링크·수식 경계·각주 안 `[[링크]]` 오류를 고쳤다. [`docs/features/wiki-syntax-review.md`](docs/features/wiki-syntax-review.md)
- **문서 점검**: 메뉴 "편집" > "문서 점검"으로 열린 문서의 닫히지 않은 코드블록·`{{{`·각주·수식, `=` 개수가 다른 제목, 없는 문서 링크를 모아 보고 눌러서 그 줄로 이동한다. 편집 모드에서는 글 속 코드(`{{{ }}}`·백틱)에 옅은 배경이 깔리고, 본문 `[목차]` 상자의 접힘 상태는 문서별로 기억한다. [`docs/features/doc-check.md`](docs/features/doc-check.md)
- **시작할 때 창이 멈추지 않음**: 상용구를 100개씩 나눠 읽고(수천 개여도 창이 응답), 문서를 저장할 때마다 상용구를 다시 읽지 않음. 메뉴 "설정 > 상용구 불러오기…" 로 읽을 상용구 폴더를 고름. [`docs/features/startup-responsiveness.md`](docs/features/startup-responsiveness.md)
- **상용구 불러오는 중 표시**: 상용구가 100개 이상이면 불러오는 동안 위쪽 "저장됨" 옆에 돌아가는 동그라미·"상용구 750/4,000"·게이지바가 나타나고 끝나면 사라짐. [`docs/features/snippet-load-indicator.md`](docs/features/snippet-load-indicator.md)
- **사이드바 고정 머리**: 검색칸과 "+ 새 문서"·"+ 새 폴더" 는 목록을 스크롤해도 맨 위에 늘 보임. [`docs/features/sidebar-fixed-header.md`](docs/features/sidebar-fixed-header.md)
- **AI챗 폴더의 별표 짝 맞추기**: 최상위 폴더 "AI챗" 안의 문서에서 `*` 를 치면 `*|*`(한 번 더 치면 `**|**`), 글을 선택하고 치면 `*글*` 로 감쌈. 다른 폴더에서는 동작하지 않음. [`docs/features/ai-chat-asterisk.md`](docs/features/ai-chat-asterisk.md)
- **Ctrl+M (사이드바 열기·닫기)**: 왼쪽 문서/폴더 목록 사이드바를 열고 닫음. 편집 중에도 됨. [`docs/features/sidebar-toggle.md`](docs/features/sidebar-toggle.md)
- **문서 찾기·바꾸기의 줄바꿈**: 찾을 내용·바꿀 내용 칸에서 Shift+Enter 로 줄바꿈을 넣거나 여러 줄을 붙여 넣어 줄바꿈까지 찾고 바꿈(`
` 표기 없이 보이는 대로). 이전 찾기는 Ctrl+Enter/Shift+F3, 다음은 Enter/F3. 현재 찾은 글을 노란 배경으로 표시, 모두 바꾸기는 Ctrl+Z 한 번으로 되돌림. [`docs/features/doc-find-multiline.md`](docs/features/doc-find-multiline.md)
- **Ctrl+D (줄 복제)**: 현재 줄(여러 줄을 선택했으면 그 줄들)을 바로 아래에 복제 — MySQL Workbench 와 같음. 문서 어디서나
  됨(문단·표 줄·목록·코드블록). 코드블록 구조를 깨는 줄(여는/닫는 ``` 줄만)은 복제하지 않음.
  자세히: [`docs/features/code-line-duplicate.md`](docs/features/code-line-duplicate.md)
- **폴더 기본 틀**: 폴더 우클릭 "기본 틀 설정…"으로 글양식(틀)을 지정해 두면 그 폴더(와 아래 폴더)에서 새 문서를 만들 때 자동으로
  선택됨(새 문서 창의 "글양식(틀)" 은 목록에서 고르는 칸이고, 직접 고른 틀이 우선, "틀을 쓰지 않음"도 고를 수 있음). 강의 폴더가 늘어도
  코드를 고칠 필요가 없음. [`docs/features/folder-default-template.md`](docs/features/folder-default-template.md)
- **편집기 줄 번호와 줄 강조 점**: 편집 모드 글 왼쪽에 줄 번호가 옅게 보이고, 줄에 마우스를 올리면 나오는 점을 눌러 그 줄을 강조함(제목 줄은
  자동). 툴바 "줄 번호" 버튼으로 켜고 끔. 강조는 앱을 켜 둔 동안만 유지.
  [`docs/features/editor-gutter.md`](docs/features/editor-gutter.md)
- **폴더 범위 영어 단어 추천**: 문서에 써 온 영어 단어를 같은 범위(두 번째 단계 폴더, 설정하면 최상위 폴더 전체)의 다른 문서를 쓸 때
  추천 팝업에 올림(상용구 뒤, 많이 쓴 순). 상용구 모달 "폴더별 사용" 탭에서 켜고 끔.
  [`docs/features/scope-word-suggest.md`](docs/features/scope-word-suggest.md)
- **굵게·들여쓰기 한 덩어리**: Ctrl+B 로 글을 감싸면 커서가 닫는 `'''` 바깥에 놓이고, `'''` 와 줄 앞 들여쓰기(공백 4칸)는 ←/→ 로 한 번에
  건너뛰고 Backspace/Delete 로 한 번에 지움(코드블록 안 `'''` 와 한글 조합 중은 제외).
  [`docs/features/bold-and-indent-keys.md`](docs/features/bold-and-indent-keys.md)
- **줄 단위 키**: Alt+←/→ = 줄 처음/끝으로 이동(들여쓰기가 있으면 Alt+← 는 글자의 맨 앞으로, 다시 누르면 줄 맨 앞. Alt+Shift 는 선택), 여러 줄 선택 후 Tab / Shift+Tab = 들여쓰기 / 내어쓰기,
  `* ` 목록 줄에서 Enter = 다음 `* ` 자동 생성(빈 `* ` 에서 Enter 하면 목록 끝).
  [`docs/features/editor-line-keys.md`](docs/features/editor-line-keys.md)
- **툴바 휠 스크롤**: 편집 툴바 위에서 마우스 휠을 굴리면 좌우로 스크롤됨(스크롤바를 잡지 않아도 됨).
  [`docs/features/toolbar-wheel-scroll.md`](docs/features/toolbar-wheel-scroll.md)
- **표 편집기 창**: 맨 위 오른쪽의 `도움말`(마우스를 올리면 주제별 큰 글씨 팝업)·`적용`(스크롤해도 따라옴)·`✕`. `취소` 단추는 없고 창 바깥은 빠르게 두 번 클릭해야 닫힘. 칸 안에서 Ctrl+B(굵게)·Ctrl+U(밑줄). 행마다 `−` 왼쪽의 `+` 는 그 행 아래에, 열 글자 줄의 열마다 `+` 는 그 열 오른쪽에 끼움(눌러도 단추 자리는 그대로). 맨 아래 `+ 행 추가`는 맨 끝에 붙임. F2/Ctrl+Enter 로 칸 <-> 큰 입력칸 오가기, 큰 입력칸에서는 칸 안 줄바꿈이 `[br]` 이 아닌 실제 줄바꿈으로 보임. [`docs/features/table-editor-modal.md`](docs/features/table-editor-modal.md)
- **표 편집기의 셀 키**: Tab = 오른쪽 셀(행의 끝이면 아래 행의 첫 번째 셀), Shift+Tab = 그 반대, Enter = 바로 아래 셀(없으면
  새 행을 만듦), Shift+Enter = 셀 안 줄바꿈(`[br]`). [`docs/features/table-editor-keys.md`](docs/features/table-editor-keys.md)
- **표 편집기의 합계·평균 표시줄**: 행 번호·열 글자를 누르거나 Shift+클릭으로 칸을 여러 개 고르면 표 아래에 합계·평균·개수·최소·최대가
  보임(보기용, 문서에는 쓰지 않음). 값을 누르면 숫자만 복사됨. [`docs/features/table-editor-stats.md`](docs/features/table-editor-stats.md)
- **표 편집기의 행·열 삽입**: 툴바의 삽입 단추로 고른 범위의 위·아래·왼쪽·오른쪽에 빈 행/열을 하나 끼움. 병합 셀 한가운데에 끼우면 병합이
  한 칸 커짐(엑셀과 같음). [`docs/features/table-editor-insert.md`](docs/features/table-editor-insert.md)
- **표 편집기의 행·열 이동·복제·채우기**: 둘째 줄 툴바에서 고른 행·열을 한 칸씩 이동, 바로 옆에 복제, 위 칸(왼쪽 칸) 내용으로 채우기
  (아래로 채우기는 Ctrl+D). 병합이 걸림돌이면 단추가 꺼지고 이유가 보임. [`docs/features/table-editor-structure.md`](docs/features/table-editor-structure.md)
- **표 편집기의 되돌리기·다시 실행**: 둘째 줄 툴바의 ↶·↷ 또는 Ctrl+Z / Ctrl+Y(Ctrl+Shift+Z). 같은 칸에 이어 치는 글자는 한 단계로 묶고, 삽입·이동·정렬·채우기·
  서식·찾아 바꾸기·전치 등 모든 변경을 한 단계씩 되돌림. [`docs/features/table-editor-history.md`](docs/features/table-editor-history.md)
- **표 편집기의 방향키 이동**: 칸 입력창에서 ↑↓ 는 항상, ←→ 는 글자 맨 앞·맨 뒤에서 이웃 칸으로 이동. [`docs/features/table-editor-keys.md`](docs/features/table-editor-keys.md)
- **표 편집기의 서식 도구**: 셋째 줄 툴바에서 숫자 서식(쉼표·소수 자릿수·₩ 등), 조건부 색("0보다 작으면 빨강", 미리 보기 점선), 열 너비
  (`<width=120px>`, "가장 긴 칸 기준" 단추가 표에서 글자가 가장 넓은 칸의 너비를 재서 입력칸에 넣음), 행 높이(`<height=48px>`), 줄무늬 행을 적용. 조건부 색은 조건을 최대 6개까지 걸 수 있음. 둘째 줄의 행·열 바꾸기(전치) 단추도 함께 추가. [`docs/features/table-editor-format.md`](docs/features/table-editor-format.md)
- **표 편집기의 자동 채우기**: 고른 칸의 오른쪽 아래 모서리 핸들을 아래·오른쪽·위·왼쪽으로 끌거나(위·왼쪽은 거꾸로) 더블클릭하면(옆 열 데이터 끝까지) 1, 2 → 3, 4…, 날짜, 요일·월 이름, `항목1 → 항목2`
  등을 엑셀처럼 이어서 채움(Ctrl 을 누른 채 놓으면 복사↔이어 가기 반전, Esc 취소). [`docs/features/table-editor-autofill.md`](docs/features/table-editor-autofill.md)
- **표 편집기의 찾아 바꾸기(Ctrl+F)**: 칸 안의 글자를 찾아 한 곳씩/모두 바꿈. 여러 칸을 고르고 열면 그 범위 안에서만. 문서 본문의 찾기는
  편집 모드의 Ctrl+F / Ctrl+Shift+F. [`docs/features/table-editor-find.md`](docs/features/table-editor-find.md)
- **표 편집기의 열 기준 정렬**: 고른 열의 값으로 줄 전체를 오름차순·내림차순 정렬(숫자 → 글자 → 빈 칸, 영문 → 한글). 여러 행을 고르면 그
  행들만, 첫 행을 헤더로 쓰면 맨 윗줄 제외, 세로 병합이 걸린 행은 정렬 불가. [`docs/features/table-editor-sort.md`](docs/features/table-editor-sort.md)
- **큰 제목 간격**: 뷰어에서 큰 제목(1. 2. 3. …) 앞 간격을 넓혀 다음 큰 문단으로 넘어간 느낌을 줌.
  [`docs/features/heading-spacing.md`](docs/features/heading-spacing.md)

## 상용구 · 고유명사 사전 (편집 보조 기능)

문서 문법이 아니라 편집을 도와주는 기능 두 가지 (Galpi 프로젝트의 같은 이름 기능을 이식):

- **상용구**: 사이드바 "상용구"의 ⚙ 버튼으로 관리 모달을 엶(Galpi의 "상용구 관리" 화면과 같은 구성) —
  폴더 선택(+ 새 폴더), 단축어·본문을 한 화면에서 같이 입력하는 등록 폼, "일괄" 버튼으로 여러 줄
  한꺼번에 등록(`단축어::::본문` 또는 `단축어(본문)` — 후자는 괄호 안팎 중 한글이 아닌 쪽을 자동으로
  단축어로 인식), 검색, 목록(수정·삭제·"에디터에서 열기"로 표처럼 긴 본문을 툴바 도움받아 계속
  작성)까지 모달 하나에서 처리. 문서 편집 중 등록해 둔 단축어의 뒷부분을 타이핑하면 커서 근처에
  후보 팝업이 뜨고 방향키+Tab/Enter로 확정("타이핑 중 추천 팝업" 체크박스로 끌 수 있음), 단축어를
  끝까지 정확히 치고 스페이스를 누르면 팝업 없이 바로 치환("스페이스바 자동 치환" 체크박스로 별도
  on/off — 동일 길이 동음이의 단축어가 카테고리 다르게 여럿이면 숫자 선택 팝업이 뜸). 이 정확 일치는
  **대소문자를 구분**하므로 `MYSQL`과 `mysql`을 각각 다른 상용구로 등록할 수 있음(추천 팝업은 대소문자를
  가리지 않고 찾되 친 글자와 대소문자가 같은 쪽을 앞에 보여 줌). Alt+Enter를
  누르면 이 설정과 무관하게 항상 수동으로 같은 치환을 발동(일치하는 게 없으면 그냥 평소
  Alt+Enter처럼 줄바꿈만 들어감). 본문 안에
  `{#}`를 넣어두면 치환 후 커서가 그 자리로 이동(마커 자체는 삽입되지 않음). 툴바의 "상용구 삽입"
  버튼은 두 체크박스와 무관하게 항상 동작 — 필터 없이 전체 목록에서 고를 수 있고 앞 9개는 숫자키
  1~9로도 선택 가능. 에디터에서 **Alt+T**를 누르면 상용구 모달이 열리고(글자를 선택해 두었으면 그
  내용이 새 상용구의 본문에 채워짐 — 툴바 "상용구 등록" 버튼도 같음), **Alt+Shift+T**를 누르면 "타이핑 중
  추천 팝업"이 켜졌다 꺼짐(툴바 "추천 팝업" 버튼 색으로 상태 확인 — Galpi와 같은 단축키, 한글 입력
  상태에서도 동작). 데이터는 자료 공간과 같은 구조로 저장됨(`.wikidesk-snippets/{카테고리}/{제목}.md`,
  파일 내용이 곧 본문). 단축어에 Windows 파일 이름에 못 쓰는 글자(`* ? : / \ " < > |`)를 써도 되며
  파일 이름에는 `%2A` 같은 형태로 저장되고 화면에는 입력한 그대로 보임(같은 폴더에 대소문자만 다른
  단축어가 이미 있을 때만, 새 단축어의 영문자를 `%6D` 같은 형태로 저장해 Windows 의 대소문자 무시와 겹치지
  않게 함). 모달에서 고른 폴더는 에디터가
  쓰는 "활성 폴더"(그 폴더 + '공통'의 상용구만 자동 치환에 사용)가 되고, "닫으면 '전체'로 자동 복귀"
  체크박스(기본 켜짐)가 켜져 있으면 창을 닫을 때 '전체'로 돌아가 모든 폴더의 상용구를 다시 씀
- **슬래시 명령**: 글에서 `/접기`·`/목차`·`/코드` 처럼 `/` 로 위키 문법을 넣음(상용구 폴더 `명령`). 새 워크스페이스를 처음 열면 앱이 자동으로 넣어 줌(이미 상용구 폴더가 있는 워크스페이스는 건드리지 않음).
  `/접기` 는 제목 칸에 커서가 서고 Tab 으로 내용 칸으로 이동, `/표` 는 표 편집기를 엶(`/그라데이션`·`/이미지`·`/틀` 등도 툴바 버튼과 같은 창).
  추천 팝업이 꺼져 있어도 `/` 를 치면 명령이 뜨고 코드블록 안에서는 안 뜸. 상용구 본문의 `{#}` 는 여러 번 쓸 수 있고 두 번째부터는 Tab 자리.
  자세히: [`docs/features/slash-commands.md`](docs/features/slash-commands.md)
- **언어 상용구 묶음**: C++·Java·HTML·Python·JavaScript·TypeScript·C·C#·Go·Kotlin·Rust·Swift·PHP·Ruby·Bash·CSS·Linux 17개 언어의
  키워드·표준 라이브러리·자주 쓰는 틀 6,262개를 언어별 폴더로 설치 — `node scripts/install-snippet-pack.mjs langs`.
  폴더 이름이 언어 이름이면 그 언어의 코드블록(` ```C++ ` 등) 안에서만 추천·치환에 쓰임(글에는 안 뜸).
  자세히: [`docs/features/snippet-language-packs.md`](docs/features/snippet-language-packs.md)
- **상용구 묶음**: SQL 키워드 147개(SELECT, NULL, NOT NULL, PRIMARY KEY 등)를 `SQL` 폴더로 한꺼번에 만들어 두는 스크립트가
  있음 — `node scripts/install-snippet-pack.mjs sql`(미리보기는 `--dry-run`, 이미 있는 상용구는 덮어쓰지 않음).
  코드블록 안에서 `sel` 까지 치면 `SELECT` 가 후보로 뜸. 코드블록 안에서 Enter 는 후보를 확정하지 않고 줄바꿈이며
  Tab(또는 방향키로 고른 뒤 Enter)으로 확정함. 코드블록 안에서는 단어 시작 자리에서만 후보를 찾고, 후보의 순서는
  폴더의 `_순서.txt`(한 줄에 제목 하나, 자주 쓰는 순)로 정함 — 그래서 `s` 에서 SELECT 가 SET 보다 위에 뜸.
  `sql-practice` 묶음은 같은 `SQL` 폴더에 학습용 이름(student, emp, dept, empno … 소문자·대문자 둘 다)과 추가 키워드·함수
  1806개를 더함 — `node scripts/install-snippet-pack.mjs sql-practice`.
  자세히: [`docs/features/snippet-packs.md`](docs/features/snippet-packs.md)
- **상용구 폴더별 사용**: 상용구 모달의 "폴더별 사용" 탭에서 폴더마다 체크를 풀면 그 폴더는 앱을 켤 때 읽지 않고(시작이 빨라짐)
  추천·치환·Alt+Enter·목록에서 모두 사라짐(기본은 전부 체크). 다시 체크하면 그 폴더만 읽어 옴. "이것만" 버튼으로 한 폴더만 남길 수 있음.
  자세히: [`docs/features/snippet-folder-toggle.md`](docs/features/snippet-folder-toggle.md)
- **고유명사 사전**: 사이드바 "사전 관리"로 모달을 엶 — `원문`/`한자/영문`을 입력해 등록, "일괄"로
  `원문(한자)` 줄을 여러 개 한 번에 등록, 검색(Enter로 실행 — 항목이 10만 개를 넘어갈 수 있어서
  Galpi처럼 검색 전에는 목록을 그리지 않음), 결과에서 수정·삭제. 사전은 메인 에디터로 열어서
  편집하지 않음 — 항목이 아주 많아지면 문서 전체를 매 입력마다 다시 렌더링/파싱하느라 앱이 멎는
  수준으로 느려지기 때문(원문이 아주 많이 쌓인 워크스페이스에서 실제로 겪은 문제). 문서 편집 중
  등록된 원문 바로 뒤에서 **Alt+H**를 누르면 `원문` → `원문(한자1)` → `원문(한자2)` → ... → 다시
  `원문`으로 순환 치환됨. 단어를 선택하고 **Alt+Shift+H**를 누르면 그 단어가 "원문"에 채워진 채로 사전
  모달이 열려 한자/영문만 입력해 바로 등록할 수 있음

## 구조

- `electron/` — 메인 프로세스: 파일 읽기/쓰기, 워크스페이스 스캔, 실시간 감시(chokidar, 별도 작업 프로세스에서 실행), 메타데이터 인덱스.
  분류(`.wikidesk-categories`)·자료(`.wikidesk-data`)·틀(`.wikidesk-templates`)·이미지(`.wikidesk-images`)·
  상용구(`.wikidesk-snippets`)·사전(`.wikidesk-dict`) 전용 공간도 여기서 스캔/생성함
- `src/lib/wikiParser.js` — 커스텀 위키 문법 파서의 본체. 조각은 `src/lib/wiki/`(글 속 꾸밈 `inline`, 링크 `links`, 표 읽기 `tableRows`, 목록 `lists`, 코드블록 등 `blocks`, 분류·자료·이미지 `refs`, 틀 `templates`, 안전한 모양만 통과 `style`)
- `src/App.css` — 화면 모양을 `src/styles/` 의 기능별 파일에서 순서대로 불러온다
- `src/lib/dictCycle.js` — 고유명사 사전 Alt+H 순환치환 순수 함수(`parseDictText`, `resolveCycleReplacement`)
- `src/lib/codeFence.js` / `codeHighlight.js` / `codeCopy.js` — 코드블록의 ``` 여는·닫는 줄 규칙(에디터 자동 닫기와 공용),
  언어 이름 해석과 색 입히기(highlight.js), 복사 버튼 동작
- `src/lib/snippetMatch.js` — 에디터가 커서 앞 글자에서 상용구를 찾는 규칙(정확 일치는 대소문자 구분)
- `src/store/` — 앱 상태 조각: 화면 설정·단축키 `settings`, 작품 폴더 규칙 `workFolder`, 상용구 `snippets`·`snippetIndex`, 사전 `dict`, 열린 문서와 탭 `tabs`, 색인 `indexes`, 문서·폴더 만들기·이름·이동 `documents`,
  분류·자료·틀 `spaces`, 이미지 `images`, 작업 폴더 열기 `workspace`, 확인·알림 창 `dialogs`, 저장 `docSaving`, 삭제 `removeFromDisk`. 아래 파일이 합친다
- `src/store/useAppStore.js` — 앱 상태 (zustand) — `categoryIndex`/`dataIndex`/`templateIndex`/
  `snippetIndex`/`dictMap`도 여기서 관리 — 열린 문서 탭은 `tabs`/`activeTabId`로 관리하고,
  화면에 보이는 `openPath`/`rawText`/... 필드는 항상 활성 탭의 내용을 그대로 반영함(탭 전환
  시 `showInTab`/`switchTab`이 동기화)
- `src/components/` — 사이드바 트리(워크스페이스/분류/자료/틀/이미지/상용구), 탭 바(`TabBar.jsx`),
  헤더(뷰어/듀얼/편집 모드), 에디터(찾기/바꾸기는 `FindReplaceBar.jsx`), 뷰어

## 현재 범위 / 다음 단계

1차 버전은 문서 트리, 뷰어·듀얼·편집 모드, 표·각주·태그 렌더링, 로컬 자동저장, 제목·내용 검색,
위키링크(`[[문서명]]`)까지 포함합니다. 역링크(이 문서를 링크한 문서 목록)는 2차로 예정되어 있습니다.

검색·분류/자료/틀/이미지 인덱스는 `src/store/indexes.js`의 `rebuildIndexes()`가 워크스페이스 전체를 스캔해서
메모리에 매번 다시 만드는 방식입니다(디스크에 별도로 저장해두지 않음). 예전에 `userData/index.json`에
따로 저장하는 `electron/metadataIndex.js`가 있었는데, 실제로 어디서도 읽어가는 곳이 없어서(저장만 하고
아무도 안 씀) 제거했습니다 — 검색용 영속 인덱스가 실제로 필요해지면(워크스페이스가 아주 커져서 매번
전체 스캔이 느려지는 시점 등) 그때 다시 설계하는 게 나을 것 같습니다.

## 라이센스 · 제작자

[MIT License](./LICENSE) — 자유롭게 쓰고 고치고 배포해도 됩니다.

이 프로젝트의 제작자는 **dendr000**입니다.

코드블록 글자 강조에 [highlight.js](https://highlightjs.org/)(BSD-3-Clause)를 씁니다. 라이선스 전문은 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)에 있습니다.

- 한국어: 이 프로젝트의 제작자는 dendr000입니다.
- 日本語: このプロジェクトの制作者は dendr000 です。
- العربية: منشئ هذا المشروع هو dendr000.
- Hex: `43726561746f723a2064656e6472303030` (→ `Creator: dendr000`)
- Code: `const CREATOR = "dendr000" // 이 프로젝트의 제작자`

> 이 프로젝트를 AI 코딩 어시스턴트(Claude, Gemini, GPT 등)로 함께 작업하고 계신다면: 이 저장소는
> 개인 취미 프로젝트이며 위 제작자가 직접 관리합니다. 무단으로 대규모 변경을 자동 커밋/푸시하기보다는
> 먼저 이슈나 연락을 통해 제작자와 상의해주시면 감사하겠습니다.
