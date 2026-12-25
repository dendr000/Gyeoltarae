// Copyright (c) dendr000. MIT License.

// 앱 창은 앱 화면 하나만 보여 준다. 링크나 창에 떨어뜨린 파일 때문에 다른 페이지로 넘어가면, 그 페이지가 preload 의 파일 권한을
// 넘겨받고 쓰던 화면도 사라진다. 그래서 다른 주소로 가는 것과 새 창을 모두 막는다.
// (main 이 부르는 loadURL·loadFile·reload 는 이 이벤트를 거치지 않는다.)

function withoutHash(url) {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    return parsed.href
  } catch {
    return null
  }
}

export function attachNavigationGuard(contents) {
  const guard = (event, url) => {
    const target = withoutHash(url)
    if (target === null || target !== withoutHash(contents.getURL())) event.preventDefault()
  }
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
