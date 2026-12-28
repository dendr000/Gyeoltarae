// Copyright (c) dendr000. MIT License.

// 문서 속 음악([[파일:이름]], mp3)의 재생. 재생 막대의 HTML 은 wiki/refs.js(renderAudioBlock)가 만들고, 소리는 화면 밖의 재생기 하나가 낸다.
// 그래서 글을 쓰는 동안 미리보기가 새로 그려져도 끊기지 않고, 새로 생긴 막대에는 지금 상태를 다시 그려 준다.
// 한 번에 하나만 재생하고, 재생 중인 음악의 막대가 화면에서 없어지면(다른 문서로 이동, 줄 삭제, 편집 모드) 멈춘다. 멈출 단추가 없는 소리가 남지 않게 하기 위해서다.
// 시험: tests/lib/audioPlayer.test.js

export function formatTime(seconds) {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const MESSAGES = {
  loading: '불러오는 중',
  error: '재생할 수 없음',
  blocked: '한 번 더 누르세요', // 폰 브라우저는 누른 뒤 오래 지나면 소리를 막는다(큰 파일을 받는 동안). 다시 누르면 받아 둔 것을 바로 재생한다.
}

// audio: <audio> 요소, readAudio(이름): 파일 내용(Uint8Array), makeUrl/dropUrl: 내용을 재생할 주소로 바꾸고 버리기
export function createAudioPlayer({ doc, audio, readAudio, makeUrl, dropUrl }) {
  const players = doc.getElementsByClassName('wiki-audio') // 문서가 바뀌면 저절로 바뀌는 목록
  let current = null
  let status = 'idle' // idle | loading | ready | blocked | error
  let url = null
  let turn = 0 // 불러오는 사이에 멈추거나 다른 것을 누르면 바뀐다(늦게 온 결과를 버린다)

  // 값이 다를 때만 쓴다. 글자는 있던 글자 노드의 내용만 바꿔서, 화면이 바뀌었다는 알림(MutationObserver, 노드 추가·삭제만 봄)을 스스로 일으키지 않는다.
  function paintOne(el) {
    const active = el.dataset.audioName === current
    const playing = active && status === 'ready' && !audio.paused
    const state = !active ? 'idle' : status === 'ready' ? (playing ? 'playing' : 'paused') : status
    if (el.dataset.state !== state) el.dataset.state = state

    const button = el.querySelector('.wiki-audio-toggle')
    const label = playing ? '일시정지' : '재생'
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label)

    const duration = active && status === 'ready' && Number.isFinite(audio.duration) ? audio.duration : 0
    const position = duration > 0 ? audio.currentTime : 0
    const seek = el.querySelector('.wiki-audio-seek')
    seek.disabled = duration === 0
    seek.max = String(duration || 100)
    seek.value = String(position)

    const text = MESSAGES[state] ?? (duration > 0 ? `${formatTime(position)} / ${formatTime(duration)}` : '0:00')
    const node = el.querySelector('.wiki-audio-time').firstChild
    if (node.nodeValue !== text) node.nodeValue = text
  }

  function paint() {
    for (const el of players) paintOne(el)
  }

  function stop() {
    if (current === null) return
    turn += 1
    current = null
    status = 'idle'
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if (url) dropUrl(url)
    url = null
    paint()
  }

  async function play(myTurn) {
    try {
      await audio.play()
      if (myTurn === turn) status = 'ready'
    } catch (err) {
      if (myTurn !== turn || err?.name === 'AbortError') return // 바로 일시정지한 것은 오류가 아니다
      status = err?.name === 'NotAllowedError' ? 'blocked' : 'error'
    }
    paint()
  }

  async function start(name) {
    stop()
    turn += 1
    const myTurn = turn
    current = name
    status = 'loading'
    paint()
    let bytes
    try {
      bytes = await readAudio(name)
    } catch {
      if (myTurn !== turn) return
      status = 'error'
      paint()
      return
    }
    if (myTurn !== turn) return
    url = makeUrl(bytes)
    audio.src = url
    await play(myTurn)
  }

  function toggle(name) {
    if (name !== current || status === 'error') return start(name)
    if (status === 'loading') return stop()
    if (status === 'ready' && !audio.paused) return audio.pause()
    return play(turn)
  }

  function onClick(e) {
    const button = e.target.closest?.('.wiki-audio-toggle')
    if (button) toggle(button.closest('.wiki-audio').dataset.audioName)
  }

  function onInput(e) {
    if (!e.target.classList?.contains('wiki-audio-seek')) return
    if (e.target.closest('.wiki-audio').dataset.audioName !== current || status !== 'ready') return
    audio.currentTime = Number(e.target.value)
    paint()
  }

  // 화면이 새로 그려진 뒤: 재생 중인 음악의 막대가 남아 있으면 상태를 다시 그리고, 없으면 멈춘다.
  function refresh() {
    if (current === null) return
    if ([...players].some((el) => el.dataset.audioName === current)) paint()
    else stop()
  }

  // 재생 도중 깨진 곳을 만난 경우
  function onAudioError() {
    if (current === null || status !== 'ready') return
    status = 'error'
    paint()
  }

  const AUDIO_EVENTS = ['play', 'pause', 'timeupdate', 'durationchange', 'ended']

  function attach() {
    doc.addEventListener('click', onClick)
    doc.addEventListener('input', onInput)
    for (const name of AUDIO_EVENTS) audio.addEventListener(name, paint)
    audio.addEventListener('error', onAudioError)
    const observer = new MutationObserver(refresh)
    observer.observe(doc.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      stop()
      doc.removeEventListener('click', onClick)
      doc.removeEventListener('input', onInput)
      for (const name of AUDIO_EVENTS) audio.removeEventListener(name, paint)
      audio.removeEventListener('error', onAudioError)
    }
  }

  return { attach, stop, toggle, refresh, onInput }
}
