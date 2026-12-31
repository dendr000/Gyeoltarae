// Copyright (c) dendr000. MIT License.
// 편집창 시험 목록. start 의 ¦ 는 커서, «…» 는 선택한 글이다. 기대하는 결과는 expected.json 에 있다(갱신 방법: editorKeys.test.js).
// 동작: '키 이름' | { type: 한 글자씩 치기 } | { compose, commit: 한글 조합과 확정 } | { paste } | { click: 단추 글자 } | { at: [x, y] } | { right: [x, y] 우클릭 } | { drag: [x1, y1, x2, y2] } | { double: [x, y] } | { side: 'back'·'forward' 마우스 옆 단추 } | { cell·shiftCell·rightCell: [행, 열] 표 편집기 칸 누르기 } | { region: 영역 확대창 } | { rightInRegion: [x, y] } | { store: [동작, ...값] } | { open: 상태 바꾸기 }
const type = (text) => ({ type: text })
const click = (text) => ({ click: text })
const c = (name, start, steps, more = {}) => ({ name, start, steps, ...more })
const sql = (inside) => `글\n\`\`\`sql\n${inside}\n\`\`\`\n끝`
const yml = (inside) => `\`\`\`yml\n${inside}\n\`\`\``
const long = Array.from({ length: 80 }, (_, i) => `줄 ${i + 1}`).join('\n')

const rows = Array.from({ length: 12 }, (_, i) => `||${i}가||${i}나||`).join('\n')
const cells = { record: ['표칸'] }

const copied = (dragCopy) => ({ record: ['클립보드'], clipboard: '전에 복사한 글', state: { dragCopy } })

const back = { side: 'back' }
const forward = { side: 'forward' }

const music = { state: { imageIndex: Object.fromEntries(['밤', '가을', '바다', '밤바다'].map((name) => [name, { name, kind: 'audio' }])) } }
const list = (caret) => `{{{#!재생목록 여름 | 반복\n[[파일:밤]]\n[[파일:바${caret}다|반복]]\n[[파일:옛 노래]]\n}}}`

export const CASES = [
  // 글 쓰기와 되돌리기
  c('글자와 줄바꿈을 친다', '가¦나', [type('ab'), 'Enter', type('c')]),
  c('한글을 조합해 확정한다', '¦', [{ compose: 'ㅎ' }, { compose: '하' }, { compose: '한' }, { commit: '한' }, { compose: 'ㄱ' }, { compose: '글' }, { commit: '글' }]),
  c('한글 조합 중의 글도 앱 상태에 들어간다', '* 가¦', [{ compose: '나' }]),
  c('선택한 글 위에 친다', '가«나다»라', [type('x')]),
  c('여러 줄을 붙여 넣는다', '가¦나', [{ paste: '하나\n둘' }]),
  c('자동으로 넣은 글도 Ctrl+Z 로 되돌아간다', '«굵게»', ['Ctrl+B', 'Ctrl+U', 'Ctrl+Z', 'Ctrl+Z']),
  c('Ctrl+Y 로 다시 한다', '«굵게»', ['Ctrl+B', 'Ctrl+Z', 'Ctrl+Y']),

  // 꾸미기 단축키
  c('Ctrl+B 선택한 글 굵게', '가 «나» 다', ['Ctrl+B', type('z')]),
  c('Ctrl+B 선택 없음', '가¦', ['Ctrl+B', type('z')]),
  c('Ctrl+Shift+B 도 굵게(Caps Lock 대비)', '«가»', ['Ctrl+Shift+B']),
  c('Ctrl+U 밑줄', '«가»', ['Ctrl+U']),
  c('Ctrl+Shift+Alt+- 취소선', '«가»', ['Ctrl+Shift+Alt+-']),
  c('Ctrl+S 저장', '가¦', ['Ctrl+S']),

  // 짝 맞추기
  c('괄호를 치면 닫는 괄호가 생긴다', '¦', [type('(a)b')]),
  c('여러 가지 짝', '¦', [type('{"x"}')]),
  c('선택한 글을 괄호로 감싼다', '가 «나» 다', [type('<')]),
  c('작은따옴표 세 번', '¦', [type("'''")]),
  c('짝이 없는 닫는 괄호', '가¦', [type(')')]),
  c('백틱 세 개는 코드블록', '가\n¦', [type('```sql'), 'Enter', type('x')]),
  c('열린 코드블록 안의 백틱 세 개는 닫는 줄', '```sql\nx\n¦', [type('```')]),

  // 별표(AI챗 폴더)
  c('AI챗: 별표 하나', '¦', [type('*a*b')], { folder: 'AI챗' }),
  c('AI챗: 별표 둘은 굵게', '¦', [type('**a')], { folder: 'AI챗/묶음' }),
  c('AI챗: 별표 뒤 공백은 목록', '¦', [type('* a')], { folder: 'AI챗' }),
  c('AI챗: 자리를 옮겼다 돌아와 친 별표는 넘어가기', '¦', [type('*'), 'ArrowLeft', 'ArrowRight', type('*a')], { folder: 'AI챗' }),
  c('AI챗: 선택한 글을 별표로', '«가»', [type('*')], { folder: 'AI챗' }),
  c('다른 폴더에서는 별표가 하나만', '¦', [type('*a')]),

  // 문서 링크
  c('링크를 닫으면 실제 이름으로 바뀐다', '¦', [{ paste: '[[치고마]]' }, type('z')]),
  c('짝으로 생긴 ]] 를 넘어가도 바뀐다', '[[치고마¦]]', [type(']]')]),
  c('링크 안에서 Enter 는 밖으로 나간다', '[[치고마¦]] 뒤', ['Enter', type('z')]),
  c('표시 이름을 쓴 링크', '[[우라별칭|우라¦]]', ['Enter']),
  c('이름이 같으면 그대로', '[[같은이름¦]]', ['Enter']),
  c('같은 이름이 둘이면 그대로', '[[둘¦]]', ['Enter']),
  c('링크가 아닌 ]] 는 그대로', '가 치고마¦', [{ paste: ']]' }]),
  c('링크 안의 링크는 바꾸지 않는다', '[[가]] 치고마¦', [{ paste: ']]' }]),
  c('분류 링크는 그대로', '[[분류:치고마¦]]', ['Enter']),

  // 이미지 이름 추천
  c('이미지 이름 추천이 뜬다', '¦', [{ paste: '[[파일:' }]),
  c('이미지 이름을 걸러 방향키와 Enter 로 고른다', '[[파일:¦]]', [{ commit: '나무' }, 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'Enter']),
  c('이미지 추천을 Tab 으로 고른다', '[[파일:¦]]', [{ commit: '가' }, 'Tab']),
  c('이미지 추천을 Esc 로 닫는다', '[[파일:¦]]', [{ commit: '가' }, 'Escape']),
  c('이미지 추천에 맞는 것이 없다', '[[파일:¦]]', [{ commit: '없음' }]),
  c('이미지 추천을 마우스로 고른다', '[[파일:¦]]', [{ commit: '나' }, click('나무그늘')]),
  c('이미지 추천: 크기를 적기 시작하면 닫힌다', '[[파일:나무¦]]', [type('|')]),

  // 상용구
  c('상용구 추천이 뜨고 방향키로 옮긴다', '¦', [type('hel'), 'ArrowDown']),
  c('상용구 추천을 Enter 로 고른다', '앞 ¦', [type('hello'), 'Enter', type('z')]),
  c('상용구 추천을 Tab 으로 고르면 커서 자리로', '¦', [type('help'), 'Tab', type('z')]),
  c('상용구 추천을 Esc 로 닫고 Enter', '¦', [type('hel'), 'Escape', 'Enter']),
  c('상용구 추천을 마우스로 고른다', '¦', [type('hel'), click('help')]),
  c('포커스를 잃으면 추천이 닫힌다', '¦', [type('hel'), { at: [300, 660] }]),
  c('스페이스로 바꾼다', '¦', [type('hello z')]),
  c('스페이스 치환을 꺼 두면 그대로', '¦', [type('hello z')], { state: { snippetSpaceExpandEnabled: false } }),
  c('추천을 꺼 두면 뜨지 않는다', '¦', [type('hel')], { state: { snippetSuggestEnabled: false } }),
  c('추천을 꺼 두어도 / 명령은 뜬다', '¦', [type('/')], { state: { snippetSuggestEnabled: false } }),
  c('같은 제목이 둘이면 숫자로 고른다', '¦', [type('same '), type('2')]),
  c('같은 제목이 둘이면 목록이 뜬다', '¦', [type('same ')]),
  c('추천이 떠 있을 때 Alt+Enter 는 추천을 고른다', '¦', [type('hello'), 'Alt+Enter']),
  c('추천을 꺼 두어도 Alt+Enter 로 바꾼다', '앞 ¦', [type('hello'), 'Alt+Enter'], { state: { snippetSuggestEnabled: false, snippetSpaceExpandEnabled: false } }),
  c('Alt+Enter 도 같은 제목이 둘이면 목록이 뜬다', '¦', [type('same'), 'Alt+Enter'], { state: { snippetSuggestEnabled: false } }),
  c('상용구 추천에서 위쪽 화살표', '¦', [type('hel'), 'ArrowDown', 'ArrowDown', 'ArrowUp']),
  c('같은 폴더의 다른 문서에 쓴 영어 단어를 추천한다', '¦', [type('zeb')], { folder: '강의/자바', docs: { '강의/자바/가.md': 'zebra Zebra zebra', '강의/자바/나.md': 'zebu', '강의/파이썬/다.md': 'zebec' } }),
  c('영어 단어 추천: 최상위 폴더 전체', '¦', [type('zeb')], { folder: '강의/자바', docs: { '강의/자바/가.md': 'zebra', '강의/파이썬/다.md': 'zebec' }, state: { wholeScopeTopFolders: ['강의'] } }),
  c('상용구와 이름이 같은 영어 단어는 한 번만 추천한다', '¦', [type('hel')], { folder: '강의/자바', docs: { '강의/자바/가.md': 'hello helium' } }),
  c('영어 단어는 스페이스로 바뀌지 않는다', '¦', [type('zebra x')], { folder: '강의/자바', docs: { '강의/자바/가.md': 'zebra' } }),
  c('자리를 옮기기 전에 지워도 다음 자리가 맞는다', '¦', [type('/'), { commit: '칸' }, 'Enter', type('abc'), 'Backspace', 'Backspace', 'Tab', type('z')]),
  c('Tab 으로 다음 자리로 건너뛴다', '¦', [type('/'), { commit: '칸' }, 'Enter', type('a'), 'Tab', type('bb'), 'Tab', type('c')]),
  c('자리를 다 쓴 뒤의 Tab 은 들여쓰기', '¦', [type('/'), { commit: '칸' }, 'Enter', 'Tab', 'Tab', 'Tab']),
  c('모르는 동작 상용구는 글자 그대로', '¦', [type('/'), { commit: '모름' }, 'Enter']),
  c('/표 는 표 편집기를 연다', '가 ¦', [type('/'), { commit: '표' }, 'Enter']),
  c('/분류 는 이름을 물어 넣는다', '가 ¦', [type('/'), { commit: '분류' }, 'Enter'], { answers: [{ name: '새 분류' }] }),
  c('코드블록 안에서만 그 언어의 상용구', sql('¦'), [type('se')]),
  c('글에서는 언어 상용구가 안 뜬다', '¦', [type('sel')]),
  c('코드블록 안의 Enter 는 줄바꿈', sql('¦'), [type('se'), 'Enter']),
  c('코드블록 안에서 방향키로 고른 뒤 Enter', sql('¦'), [type('se'), 'ArrowDown', 'Enter', type('x'), 'Tab', type('y')]),
  c('추천이 떠 있을 때 숫자는 그냥 글자', '¦', [type('hel1')]),
  c('코드블록 안에서는 낱말 가운데부터 찾지 않는다', sql('¦'), [type('xse')]),
  c('코드블록 안에서 이름 뒤 스페이스는 함수 호출로 바꾸지 않는다', '```c\n¦\n```', [type('printf x')]),
  c('코드블록 안에서 Alt+Enter 는 함수 호출로 바꾼다', '```c\n¦\n```', [type('printf'), 'Escape', 'Alt+Enter']),
  c('폴더를 하나로 좁히면 그 폴더만', '¦', [type('same ')], { state: { activeSnippetFolder: '갑' } }),
  c('끈 폴더의 상용구는 안 뜬다', '¦', [type('hel')], { state: { disabledSnippetFolders: ['인사'] } }),
  c('Alt+T 는 선택한 글로 상용구 창', '가«나»다', ['Alt+T']),
  c('Alt+Shift+T 는 추천을 끈다', '¦', [type('hel'), 'Alt+Shift+T'], { record: ['추천설정'] }),
  c('화살표로 옮기면 추천을 다시 본다', 'hel¦x', ['ArrowLeft', 'ArrowRight']),

  c('상용구 삽입 목록에서는 숫자 아닌 글자를 치면 목록이 닫힌다', '가¦', [click('상용구 삽입'), type('q')]),

  // 사전
  c('Alt+H 로 한자 순환', '용¦', ['Alt+H']),
  c('Alt+H 두 번', '용¦', ['Alt+H', 'Alt+H']),
  c('Alt+H 맞는 말이 없음', '없¦', ['Alt+H']),
  c('Alt+H 선택했으면 아무 일 없음', '«용»', ['Alt+H']),
  c('Alt+Shift+H 는 선택한 글로 사전 창', '가«용»', ['Alt+Shift+H']),

  // 움직이기와 지우기
  c('Alt+왼쪽은 줄 처음', '가\n나다¦라', ['Alt+ArrowLeft']),
  c('Alt+오른쪽은 줄 끝', '가\n나¦다라\n마', ['Alt+ArrowRight']),
  c('Alt+Shift+왼쪽은 줄 처음까지 선택', '나다¦라', ['Alt+Shift+ArrowLeft', type('x')]),
  c("오른쪽 화살표는 ''' 를 한 번에", "가¦'''나", ['ArrowRight', type('x')]),
  c("왼쪽 화살표는 ''' 를 한 번에", "가'''¦나", ['ArrowLeft', type('x')]),
  c("Shift+오른쪽은 ''' 를 한 번에 선택", "가¦'''나", ['Shift+ArrowRight', 'Shift+ArrowRight']),
  c("Shift+왼쪽으로 선택했다 줄인다", "가'''나¦", ['Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowRight']),
  c("Backspace 는 ''' 를 한 번에 지운다", "가'''¦나", ['Backspace']),
  c("Delete 는 ''' 를 한 번에 지운다", "가¦'''나", ['Delete']),
  c('들여쓰기 네 칸을 한 번에 지운다', '        ¦가', ['Backspace']),
  c('글 가운데 Backspace 와 Delete', '가나¦다라', ['Backspace', 'Delete']),
  c('선택한 글을 Backspace 로 지운다', "가«'''나»다", ['Backspace']),
  c('Home 과 Shift+End', '가나¦다', ['Home', 'Shift+End']),

  // 줄 다루기
  c('Alt+위로 줄을 옮긴다', '가\n나¦\n다', ['Alt+ArrowUp']),
  c('Alt+아래로 여러 줄을 옮긴다', '«가\n나»\n다', ['Alt+ArrowDown']),
  c('거꾸로 선택한 줄을 옮겨도 방향이 남는다', '가\n나\n다¦\n라', ['Shift+ArrowUp', 'Alt+ArrowDown']),
  c('거꾸로 선택하고 Tab', '가\n나¦', ['Shift+ArrowUp', 'Tab']),
  c('맨 윗줄은 더 못 올린다', '가¦\n나', ['Alt+ArrowUp']),
  c('줄을 옮기면 추천이 닫힌다', '가\n¦', [type('hel'), 'Alt+ArrowUp']),
  c('Ctrl+D 로 줄을 복제한다', '가\n나¦\n다', ['Ctrl+D']),
  c('Ctrl+D 로 여러 줄을 복제한다', '«가\n나»\n다', ['Ctrl+D']),
  c('Ctrl+` 로 줄을 정렬한다', '«다\n가\n나»', ['Ctrl+`']),
  c('Ctrl+` 다시 눌러도 오름차순', '«다\n가\n나»', ['Ctrl+`', 'Ctrl+`']),
  c('Ctrl+` 뒤집기를 켰으면 내림차순', '«다\n가\n나»', ['Ctrl+`', 'Ctrl+`'], { state: { sortFlip: true } }),
  c('Ctrl+Shift+` 로 묶음을 정렬한다', '«나\n  나1\n가\n  가1»', ['Ctrl+Shift+`']),
  c('바꾼 단축키로 줄을 복제한다', '가¦', ['Ctrl+D', 'Ctrl+K'], { state: { shortcuts: { 'line.duplicate': 'Ctrl+K' } } }),
  c('Ctrl+/ 로 주석을 단다', sql('a¦\nb'), ['Ctrl+/']),
  c('Ctrl+/ 두 번이면 주석을 푼다', sql('«a\nb»'), ['Ctrl+/', 'Ctrl+/']),
  c('Ctrl+/ 는 글에서는 아무 일 없음', '가¦', ['Ctrl+/']),

  // Tab
  c('Tab 은 공백 네 칸', '가¦나', ['Tab']),
  c('Tab 으로 여러 줄 들여쓰기', '«가\n나»', ['Tab']),
  c('Shift+Tab 으로 내어쓰기', '    가¦', ['Shift+Tab']),
  c('Shift+Tab 내어쓸 것이 없음', '가¦', ['Shift+Tab']),
  c('yml 안의 Tab 은 두 칸', yml('a:¦'), ['Tab']),
  c('yml 안의 여러 줄 Tab', yml('«a\nb»'), ['Tab']),
  c('yml 안의 Backspace 는 두 칸', yml('    ¦a'), ['Backspace']),
  c('yml 안의 Enter', yml('a:¦'), ['Enter', type('b')]),

  // Enter
  c('목록을 이어 쓴다', '* 가¦', ['Enter', type('b')]),
  c('번호 목록을 이어 쓴다', '1. 가¦', ['Enter', type('b')]),
  c('인용을 이어 쓴다', '> 가¦', ['Enter', type('b')]),
  c('빈 목록에서 Enter 는 목록을 끝낸다', '* 가\n* ¦', ['Enter']),
  c('들여쓰기를 이어 쓴다', '    가¦', ['Enter', type('b')]),
  c('Shift+Enter 는 그냥 줄바꿈', '* 가¦', ['Shift+Enter', type('b')]),
  c('숫자패드 Enter 는 [br]', '가¦나', ['NumpadEnter', type('b')]),
  c('목록 가운데에서 숫자패드 Enter', '* 가¦', ['NumpadEnter']),

  // 각주 상자
  c('각주 안에서 단추가 뜬다', '가[* 나]¦', ['ArrowLeft']),
  c('각주 밖으로 나오면 단추가 사라진다', '가[* 나]¦', ['ArrowLeft', 'ArrowRight']),
  c('포커스를 잃으면 각주 단추가 사라진다', '가[* 나]¦', ['ArrowLeft', { at: [300, 660] }]),
  c('Alt+E 로 각주 상자를 연다', '가[* 나[br]다¦] 뒤', ['Alt+E']),
  c('각주 밖의 Alt+E', '가¦', ['Alt+E']),
  c('단추를 눌러 각주 상자를 연다', '가[* 나]¦', ['ArrowLeft', click('각주 편집')]),
  c('각주 상자에서 고치고 Ctrl+Enter', '가[* 나¦] 뒤', ['Alt+E', 'Enter', type('b'), 'Ctrl+Enter', type('z')]),
  c('각주 상자에서 고치고 Esc', '가[* 나¦] 뒤', ['Alt+E', type('b'), 'Escape', type('z')]),
  c('각주 상자 밖을 누르면 반영한다', '가[* 나¦] 뒤', ['Alt+E', type('b'), { at: [300, 660] }]),
  c('각주 상자를 고치지 않고 Ctrl+Enter', '가[* 나¦다] 뒤', ['Alt+E', 'Ctrl+Enter', type('z')]),
  c('각주 상자에서도 상용구를 쓴다', '가[* ¦]', ['Alt+E', type('hello')]),
  c('각주 상자에서 상용구를 Enter 로 고른다', '가[* 나¦]', ['Alt+E', type(' hello'), 'Enter', 'Ctrl+Enter']),
  c('각주 상자에서 Esc 는 추천부터 닫는다', '가[* 나¦]', ['Alt+E', type(' hel'), 'Escape']),
  c('각주 상자에서 동작 상용구는 실행하지 않는다', '가[* 나¦]', ['Alt+E', type(' /'), { commit: '표' }, 'Enter']),
  c('각주 상자에서 굵게와 짝', '가[* 나¦]', ['Alt+E', 'Ctrl+B', type('b'), 'ArrowRight', type('(')]),
  c('각주 상자에서 링크 이름이 바뀐다', '가[* 나¦]', ['Alt+E', { paste: '[[치고마]]' }]),
  c('각주 상자에서 한자 순환', '가[* 용¦]', ['Alt+E', 'Alt+H']),
  c('각주 상자에서 사전 창', '가[* 용¦]', ['Alt+E', 'Shift+Home', 'Alt+Shift+H']),
  c('각주 상자에서 상용구 창', '가[* 용¦]', ['Alt+E', type('b'), 'Alt+T']),
  c('각주 상자에서 Ctrl+F 는 본문 찾기를 열지 않는다', '가[* 용¦]', ['Alt+E', 'Ctrl+F']),
  c('각주 상자는 화면 아래쪽에서 위로 열린다', `${long}\n[* 나]¦`, ['ArrowLeft', 'Alt+E'], { record: ['스크롤', '각주상자위치'] }),
  c('각주 상자의 취소 단추', '가[* 나¦]', ['Alt+E', type('b'), click('취소')]),

  // 찾기와 바꾸기
  c('Ctrl+F 는 선택한 글로 찾는다', '가나 «가» 가', ['Ctrl+F'], { record: ['찾은글'] }),
  c('찾을 말을 친다', 'ab ¦ab ab', ['Ctrl+F', type('ab')], { record: ['찾은글'] }),
  c('찾기에서 Enter 는 다음', 'ab ab ab¦', ['Ctrl+F', type('ab'), 'Enter', 'Enter']),
  c('찾기에서 Ctrl+Enter 는 이전', '¦ab ab ab', ['Ctrl+F', type('ab'), 'Ctrl+Enter']),
  c('찾기에서 F3 과 Shift+F3', '¦ab ab ab', ['Ctrl+F', type('ab'), 'F3', 'F3', 'Shift+F3']),
  c('찾기에서 다음 단추', '¦ab ab ab', ['Ctrl+F', type('ab'), click('다음')]),
  c('찾는 말이 없다', '¦ab', ['Ctrl+F', type('x'), 'Enter']),
  c('찾기를 Esc 로 닫는다', '¦ab ab', ['Ctrl+F', type('ab'), 'Escape', type('z')]),
  c('찾기에서 줄바꿈을 찾는다', '¦a\nb\nc', ['Ctrl+F', 'Shift+Enter'], { record: ['찾은글'] }),
  c('Ctrl+Shift+F 로 하나씩 바꾼다', '«ab» ab ab', ['Ctrl+Shift+F', click('바꿀 내용'), type('x'), 'Enter', 'Enter']),
  c('찾기 칸에서 Tab 은 이전 단추로 간다', '«ab» ab', ['Ctrl+Shift+F', 'Tab']),
  c('바꿀 내용 칸에서 Esc', '«ab» ab', ['Ctrl+Shift+F', click('바꿀 내용'), 'Escape', type('z')]),
  c('바꾼 글 안에 찾는 말이 있어도 다음 것으로 간다', '«ab» ab ab', ['Ctrl+Shift+F', click('바꿀 내용'), type('abab'), 'Enter', 'Enter']),
  c('바꾸기를 거듭 눌러도 칸에 남는다', '«ab» ab ab', ['Ctrl+Shift+F', click('바꾸기'), click('바꾸기')]),
  c('모두 바꾸기', '«ab» ab ab', ['Ctrl+Shift+F', click('모두 바꾸기')]),
  c('모두 바꾼 뒤 한 번에 되돌린다', '«ab» ab ab', ['Ctrl+Shift+F', click('모두 바꾸기'), 'Escape', 'Ctrl+Z']),
  c('찾기를 연 채 다시 열면 바꾸기로', '«ab» ab', ['Ctrl+F', 'Escape', 'Ctrl+Shift+F']),
  c('찾기를 연 채 본문에서 Ctrl+Shift+F', '¦ab ab', ['Ctrl+F', type('ab'), { at: [500, 300] }, 'Ctrl+Shift+F']),
  c('색이 입혀진 줄에서 찾은 글을 칠한다', '¦[* 가나] `다라` 마바', ['Ctrl+F', { commit: '나] `다' }], { record: ['찾은글'] }),
  c('찾은 글이 보이게 스크롤한다', `¦${long}`, ['Ctrl+F', { commit: '줄 70' }], { record: ['스크롤'] }),

  // 도구 모음
  c('도구: 제목', '«가»', [click('제목')]),
  c('도구: 목록', '가\n나¦다', [click('목록')]),
  c('도구: 인용', '가¦', [click('인용')]),
  c('도구: 구분선', '가¦나', [click('구분선')]),
  c('도구: 목차', '¦', [click('목차')]),
  c('도구: 굵게', '«가»', [click('굵게')]),
  c('도구: 기울임', '«가»', [click('기울임')]),
  c('도구: 밑줄', '«가»', [click('밑줄')]),
  c('도구: 취소선', '«가»', [click('취소선')]),
  c('도구: 위첨자', '«가»', [click('위첨자')]),
  c('도구: 아래첨자', '«가»', [click('아래첨자')]),
  c('도구: 글자색', '가 «나» 다', [click('글자 색'), click('#000000')]),
  c('도구: 각주', '가¦', [click('각주'), type('b')]),
  c('도구: 접기', '가¦', [click('접기')]),
  c('도구: 분류', '가¦', [click('분류')], { answers: [{ name: '포켓몬/세계관' }] }),
  c('도구: 분류를 취소', '가¦', [click('분류')]),
  c('도구: 별칭', '¦', [click('별칭')], { answers: [{ name: '별명' }] }),
  c('도구: 자료', '¦', [click('자료 불러오기')], { answers: [{ type: '기술', name: '번개' }] }),
  c('도구: 틀과 매개변수', '¦', [click('틀 불러오기')], { answers: [{ name: '상자', params: '이름=가, 값=나,' }] }),
  c('도구: 이미지', '가¦', [click('이미지')], { answers: ['나무'] }),
  c('도구: 이미지를 고르지 않음', '가¦', [click('이미지')]),
  c('도구: 상용구 삽입 목록', '가¦', [click('상용구 삽입')]),
  c('도구: 상용구 삽입을 숫자로', '가¦', [click('상용구 삽입'), type('8')]),
  c('도구: 상용구가 없을 때', '가¦', [click('상용구 삽입')], { state: { snippetIndex: {} } }),
  c('도구: 상용구 등록', '«가나»', [click('상용구 등록')]),
  c('도구: 추천 팝업', '가¦', [click('추천 팝업')], { record: ['추천설정'] }),
  c('도구: 그라데이션 창', '¦', [click('그라데이션')]),
  c('도구: 그라데이션을 취소', '가¦', [click('그라데이션'), click('취소')]),
  c('도구: 그라데이션을 넣는다', '가¦', [click('그라데이션'), click('삽입')]),
  c('/그라데이션 은 창을 연다', '¦', [type('/'), { commit: '그라' }, 'Enter']),

  // 표 편집기에 넣었다 빼기
  c('표: 없던 자리에 새 표', '가¦', [click('표'), click('적용')]),
  c('표: 있던 표를 고치지 않고 적용', '앞\n||=가=||=나=||\n||1||¦2||\n뒤', [click('표'), click('적용')]),
  c('표: 합친 칸과 모르는 속성', "||<table align=center><-2>가||나||\n||<|2><bgcolor=#ff0000><)>'''다'''||라||<nopad>마||\n||바||<:>사¦||", [click('표'), click('적용')]),
  c('표: 글자색을 준 칸은 그대로', "||{{{#00ff00 가}}}||{{{#red 나}}}||\n||{{{#abc '''다'''}}}||{{{#ff0000,#0000ff 라}}}¦||", [click('표'), click('적용')]),
  c('표: 표 편집기에서 고른 글자색', '||가¦||나||', [click('표'), click('글자색'), click('#e03131'), click('적용')]),
  c('표: 빈 칸에 글자색을 골라도 기호가 남지 않는다', '¦', [click('표'), click('글자색'), click('#e03131'), click('적용')]),
  c('표: 한 열짜리 표의 빈 칸도 표로 남는다', "||''''''||\n||가¦||\n|| ||", [click('표'), click('적용')]),
  c('표: 칸 수가 다른 줄과 왼쪽 정렬', '||<(>가¦||나||다||\n||라||\n||마||바||', [click('표'), click('적용')]),
  c('표: 편집기를 취소', '||가¦||', [click('표'), click('적용하지 않고')]),
  c('표: 커서가 표 밖', '||가||\n\n글¦', [click('표')]),

  // 줄바꿈이 CRLF 인 문서(메모장 등에서 만든 것): 입력 칸은 줄바꿈을 한 글자로 센다
  c('CRLF 문서: 표를 고쳐도 앞뒤 글이 그대로다', '앞\r\n\r\n||가¦||나||\r\n뒤', [click('표'), click('적용')]),
  c('CRLF 문서: 뷰어의 [편집] 이 제자리로 간다', '가\r\n나\r\n=다=\r\n라¦', [{ store: ['requestEditorJump', 6] }]),
  c('CRLF 문서: 찾은 글을 칠한다', '가\r\n나\r\n다¦', ['Ctrl+F', type('x'), 'Backspace', { paste: '다' }], { record: ['찾은글'] }),

  // 재생목록 창
  c('재생목록: 새로 만들기(누른 순서대로, 제목과 반복)', '앞¦', [click('재생목록'), type('ab'), click('밤'), click('가을'), click('넣기'), type('z')], music),
  c('재생목록: 찾기 칸에서 Enter 로 넣고 제목 칸에서 Enter 로 마치기', '¦', [click('재생목록'), 'Tab', 'Tab', { paste: '바다' }, 'Enter', { paste: '밤' }, 'Enter', 'Shift+Tab', 'Shift+Tab', 'Enter'], music),
  c('재생목록: 커서가 안에 있으면 그 목록을 고친다', `앞\n${list('¦')}\n뒤`, [click('재생목록'), click('아래로'), click('적용')], music),
  c('재생목록: 줄바꿈이 CRLF 인 문서에서도 제자리를 고친다', `앞\r\n\r\n${list('¦')}\r\n뒤`, [click('재생목록'), click('아래로'), click('적용')], music),
  c('재생목록: 빼기, 그리고 되돌리기', `앞\n${list('¦')}\n뒤`, [click('재생목록'), click('목록에서 빼기'), click('적용'), 'Ctrl+Z'], music),
  c('재생목록: 취소하면 그대로', list('¦'), [click('재생목록'), click('목록에서 빼기'), 'Escape'], music),
  c('재생목록: 곡이 없으면 넣을 수 없다', '¦', [click('재생목록'), type('a'), 'Enter'], music),

  // 우클릭 붙여넣기(clipboard 는 가짜 클립보드). 첫 줄 글자는 x=66 부터, y=96 쯤이다.
  c('우클릭: 누른 자리에 붙는다', '가나\n다라¦', [{ right: [66, 96] }], { clipboard: 'X' }),
  c('우클릭: 고른 글이 바뀌고 되돌릴 수 있다', '«가나다»\n라', [{ right: [74, 96] }, 'Ctrl+Z'], { clipboard: 'X' }),
  c('우클릭: 줄 번호 여백에서는 아무 일도 없다', '가\n나\n다¦', [{ right: [20, 125] }], { clipboard: 'X' }),
  c('우클릭: 영역 확대창 안에서도 누른 자리에 붙는다', '가나\n다라¦', [{ region: { x: 60, y: 80, width: 200, height: 100 } }, { rightInRegion: [66, 96] }], { clipboard: 'X' }),
  c('우클릭: 창 가운데의 글을 확대해도 누른 자리에 붙는다', `${long}¦`, [{ store: ['requestEditorJump', 0] }, { region: { x: 60, y: 300, width: 400, height: 200 } }, { rightInRegion: [66, 336] }], { clipboard: 'X' }),
  c('우클릭: 확대창에서 고른 글 위를 누르면 그 글이 바뀐다', '«가나다»\n라', [{ region: { x: 60, y: 80, width: 200, height: 100 } }, { rightInRegion: [80, 96] }], { clipboard: 'X' }),
  c('우클릭: 표에서 범위를 고른 뒤 다른 칸을 눌러도 그 칸에 붙는다', `${rows}¦`, [click('표'), { cell: [0, 0] }, { shiftCell: [1, 1] }, { rightCell: [6, 1] }], { ...cells, clipboard: 'X' }),
  c('우클릭: 표에서 고른 범위 안을 누르면 여러 칸에 나눠 붙는다', `${rows}¦`, [click('표'), { cell: [1, 0] }, { shiftCell: [2, 1] }, { rightCell: [2, 1] }], { ...cells, clipboard: 'ㄱ\tㄴ\r\nㄷ\tㄹ\r\n' }),
  c('우클릭: 고른 범위 안을 눌러도 복사한 글이 없으면 그대로', `${rows}¦`, [click('표'), { cell: [1, 0] }, { shiftCell: [2, 1] }, { rightCell: [2, 1] }], cells),
  c('우클릭: 한 줄 칸에서 고른 글은 줄바꿈만 붙여도 그대로', '||가나||다||¦', [click('표'), { cell: [0, 0] }, 'Ctrl+A', { rightCell: [0, 0] }], { ...cells, clipboard: '\r\n' }),

  c('우클릭: 설정에서 끄면 붙지 않는다', '가나\n다라¦', [{ right: [66, 96] }], { clipboard: 'X', state: { rightClickPaste: false } }),
  c('우클릭: 설정에서 끄면 표의 고른 범위 안도 그대로', `${rows}¦`, [click('표'), { cell: [1, 0] }, { shiftCell: [2, 1] }, { rightCell: [2, 1] }], { ...cells, clipboard: 'X', state: { rightClickPaste: false } }),

  // 드래그 복사. 읽기 화면 흉내는 y=632 에 "alpha beta"(x=2 부터)가 있다.
  c('드래그 복사: 읽기 화면에서 드래그하면 복사된다', '가¦', [{ drag: [1, 632, 300, 632] }], copied('viewer')),
  c('드래그 복사: 읽기 화면에서 더블클릭한 낱말도 복사된다', '가¦', [{ double: [8, 632] }], copied('viewer')),
  c('드래그 복사: 고른 글을 그냥 클릭하면 다시 복사하지 않는다', '가¦', [{ double: [8, 632] }, { clip: '새 글' }, { at: [8, 632] }], copied('viewer')),
  c('드래그 복사: 고른 글이 없는 클릭은 복사하지 않는다', '가¦', [{ at: [8, 632] }], copied('viewer')),
  c('드래그 복사: 읽기 화면만일 때 편집창 드래그는 복사하지 않는다', '가나다¦', [{ drag: [66, 96, 300, 96] }], copied('viewer')),
  c('드래그 복사: 편집창까지로 바꾸면 편집창도 복사된다', '가나다¦', [{ drag: [66, 96, 300, 96] }], copied('all')),
  c('드래그 복사: 빈 칸뿐인 글은 복사하지 않는다', '    \n가¦', [{ drag: [65, 96, 300, 96] }], copied('all')),
  c('드래그 복사: 줄 번호 여백을 끌면 복사하지 않는다', '«가나다»', [{ drag: [20, 96, 30, 96] }], copied('all')),
  c('드래그 복사: 키보드로 고른 글은 복사하지 않는다', '가나다¦', ['Ctrl+A'], copied('all')),
  c('드래그 복사: 끄면 복사하지 않는다', '가¦', [{ drag: [1, 632, 300, 632] }], copied('off')),

  // 마우스 옆 단추: 뒤로 = 실행 취소, 앞으로 = 다시 실행
  c('옆 단추: 뒤로 단추로 되돌린다(Ctrl+Z 와 같음)', '가¦나', [{ paste: 'X' }, 'ArrowRight', { paste: 'Y' }, back]),
  c('옆 단추: 같은 것을 Ctrl+Z 로', '가¦나', [{ paste: 'X' }, 'ArrowRight', { paste: 'Y' }, 'Ctrl+Z']),
  c('옆 단추: 앞으로 단추로 다시 실행한다', '가¦나', [{ paste: 'X' }, 'ArrowRight', { paste: 'Y' }, back, back, forward]),
  c('옆 단추: 되돌릴 것이 없으면 그대로', '가¦나', [back, forward]),
  c('옆 단추: 찾기 칸에서는 그 칸만 되돌린다', '가¦', [{ paste: 'X' }, 'Ctrl+F', { paste: '나' }, back]),
  c('옆 단추: 찾기 칸에 되돌릴 것이 없으면 본문도 그대로', '가¦', [{ paste: 'X' }, 'Ctrl+F', back]),
  c('옆 단추: 찾기 칸에서 헛눌러도 본문의 되돌리기 기록은 남는다', '가¦', [{ paste: 'X' }, 'Ctrl+F', back, 'Escape', back]),
  c('옆 단추: 찾기 칸에 다시 실행할 것이 없으면 본문도 그대로', '가¦', [{ paste: 'X' }, back, 'Ctrl+F', forward]),
  c('옆 단추: 표 편집기의 찾기 칸에서 헛눌러도 뒤의 본문은 그대로', '||가||나||¦', [{ paste: ' ' }, click('표'), 'Ctrl+F', back]),
  c('옆 단추: 표 편집기에서는 표만 되돌린다', '||가||나||¦', [{ paste: ' ' }, click('표'), { cell: [0, 0] }, 'End', { paste: 'X' }, { cell: [0, 1] }, 'End', { paste: 'Y' }, back], cells),
  c('옆 단추: 표 편집기에서 다시 실행', '||가||나||¦', [click('표'), { cell: [0, 0] }, 'End', { paste: 'X' }, back, forward], cells),
  c('옆 단추: 설정에서 끄면 그대로', '가¦', [{ paste: 'X' }, back], { state: { mouseUndo: false } }),

  // 줄 강조와 줄 번호
  c('줄 여백을 누르면 줄이 강조된다', '가\n나\n다¦', [{ at: [20, 125] }]),
  c('다시 누르면 꺼진다', '가\n나\n다¦', [{ at: [20, 125] }, { at: [20, 125] }]),
  c('마지막 줄 아래의 빈 곳은 눌러도 그대로', '가\n나\n다¦', [{ at: [20, 400] }]),
  c('제목 줄은 눌러도 그대로', '=제목=\n나¦', [{ at: [20, 100] }]),
  c('줄 번호를 끄면 여백을 눌러도 그대로', '가\n나¦', [click('줄 번호'), { at: [20, 100] }]),
  c('강조한 줄은 위에 줄을 넣으면 따라간다', '¦가\n나', [{ at: [20, 125] }, 'Ctrl+D'], { record: ['배경'] }),
  c('배경판: 제목·코드·각주', "=제목=\n글 `코드` {{{둘}}}\n[* 가[br]나] [* 다]\n\n```sql\n=아님=\n```¦", [], { record: ['배경'] }),
  c('배경판: 제목 강조와 각주 색을 끔', '=제목=\n[* 가]¦', [], { record: ['배경'], state: { headingHighlight: false, footnoteColor: false } }),

  // 바깥에서 시키는 일과 스크롤
  c('뷰어의 [편집] 으로 그 자리에', `¦${long}`, [{ store: ['requestEditorJump', 300] }], { record: ['스크롤'] }),
  c('이미지 공간의 "문서에 넣기"', '가¦나', [{ store: ['requestEditorInsert', '[[파일:나무]]'] }]),
  c('타자기 스크롤: 글을 칠 때', `${long}¦`, [type('a')], { record: ['스크롤'], state: { typewriterZone: 3 } }),
  c('타자기 스크롤: 화살표로 옮길 때', `${long}¦`, ['ArrowUp', 'ArrowUp'], { record: ['스크롤'], state: { typewriterZone: 1 } }),
  c('타자기 스크롤: 거꾸로 선택할 때', `${long}¦`, ['Shift+ArrowUp', 'Shift+ArrowUp'], { record: ['스크롤'], state: { typewriterZone: 3 } }),
  c('타자기 스크롤을 끔', `${long}¦`, [type('a')], { record: ['스크롤'] }),
  c('문서를 바꾸면 추천과 찾기가 닫힌다', '¦', [type('hel'), 'Ctrl+F', { open: { openPath: '/mock/workspace/다른.md' } }]),
  c('열린 문서가 없으면 쓸 수 없다', '', [type('a')], { disabled: true }),
]
