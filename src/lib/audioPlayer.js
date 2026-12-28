// Copyright (c) dendr000. MIT License.
import { nextMode, pickNext } from './audioQueue.js'

// 문서 속 음악([[파일:이름]], mp3)의 재생. 재생 막대의 HTML 은 wiki/refs.js(renderAudioBlock)가 만들고, 소리는 화면 밖의 재생기 하나가 낸다.
// 그래서 글을 쓰는 동안 미리보기가 새로 그려져도 끊기지 않고, 새로 생긴 막대에는 지금 상태를 다시 그려 준다.
// 한 번에 하나만 재생한다. 문서의 막대가 화면에서 없어져도(다른 탭, 편집 모드) 이어지고, 맨 아래 줄의 막대(NowPlayingBar.jsx)로 멈춘다.
// 언제 완전히 끌지(탭 닫기 등)는 components/useAudioPlayer.js 가 정한다.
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

// 음악을 누른 탭(id)을 탭 목록이 바뀐 뒤에도 따라간다. 닫혔으면 null.
// 문서 이름을 바꾸거나 옮기면 탭 수와 자리는 그대로인데 id(경로)만 바뀌므로, 같은 자리의 탭으로 본다.
export function followTab(before, after, id) {
  if (after.some((t) => t.id === id)) return id
  const index = before.findIndex((t) => t.id === id)
  return after.length === before.length ? (after[index]?.id ?? null) : null
}

const RESTART_AFTER_SECONDS = 3 // 이보다 더 들었으면 "이전 곡"이 이 곡의 처음으로 간다

// onChange(이름 또는 null): 문서에서 재생을 눌렀거나(이름) 완전히 껐을 때(null)
// onAdvance(이름): 같은 문서의 다른 곡으로 넘어갈 때(연속 재생, 이전·다음 곡), onMode(방식): 지금 방식이 바뀌었을 때
// getNames(): 재생을 누른 문서에 적힌 음악 이름들(적힌 순서), mode: 처음 방식(lib/audioQueue.js)
// audio: <audio> 요소, readAudio(이름): 파일 내용(Uint8Array), makeUrl/dropUrl: 내용을 재생할 주소로 바꾸고 버리기
export function createAudioPlayer({ doc, audio, readAudio, makeUrl, dropUrl, getNames = () => [], mode: savedMode = 'once', onChange = () => {}, onAdvance = () => {}, onMode = () => {} }) {
  const players = doc.getElementsByClassName('wiki-audio') // 문서가 바뀌면 저절로 바뀌는 목록
  let current = null
  let status = 'idle' // idle | loading | ready | blocked | error
  let repeatThis = false // [[파일:이름|반복]] 으로 적은 곡을 눌렀다: 고른 방식은 그대로 두고 이 곡만 반복한다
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

  function reset() {
    if (current === null) return
    turn += 1
    current = null
    status = 'idle'
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if (url) dropUrl(url)
    url = null
  }

  function stop() {
    if (current === null) return
    reset()
    paint()
    onChange(null)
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

  const mode = () => (repeatThis ? 'one' : savedMode)

  function setMode(id, repeat) {
    savedMode = id
    repeatThis = repeat
    audio.loop = mode() === 'one'
    onMode(mode())
  }

  // 사용자가 방식 단추를 누름. 고른 방식을 돌려준다(저장은 부르는 쪽).
  function cycleMode() {
    setMode(nextMode(mode()), false)
    return savedMode
  }

  // 돌려주는 값: 이 곡을 재생할 수 없으면 true (그사이 다른 곡으로 바뀌었으면 false)
  async function start(name) {
    reset()
    turn += 1
    const myTurn = turn
    current = name
    status = 'loading'
    paint()
    let bytes
    try {
      bytes = await readAudio(name)
    } catch {
      if (myTurn !== turn) return false
      status = 'error'
      paint()
      return true
    }
    if (myTurn !== turn) return false
    url = makeUrl(bytes)
    audio.src = url
    await play(myTurn)
    return myTurn === turn && status === 'error'
  }

  function restart() {
    audio.currentTime = 0
    return play(turn)
  }

  // 곡이 끝났거나 도중에 깨졌을 때 다음 곡으로. 재생할 수 없는 곡은 건너뛰되, 모두 안 되면 한 바퀴만 돌고 멈춘다.
  async function advance() {
    if (mode() !== 'doc' && mode() !== 'all') return
    const names = getNames()
    for (let i = 0; i < names.length; i += 1) {
      const next = pickNext(names, current, 1, mode() === 'all')
      if (next === null) return
      if (next === current) return status === 'ready' ? restart() : undefined
      onAdvance(next)
      if (!(await start(next))) return
    }
  }

  // 이전(-1)·다음(1) 곡 단추. 방식과 상관없이 문서의 끝에서는 반대쪽 끝으로 간다.
  function skip(step) {
    if (current === null) return
    const names = getNames()
    const next = pickNext(names, current, step, true) ?? names[0] ?? current
    const rewind = step < 0 && audio.currentTime > RESTART_AFTER_SECONDS
    if (status === 'ready' && (rewind || next === current)) return restart()
    if (next !== current) {
      if (repeatThis) setMode(savedMode, false)
      onAdvance(next)
    }
    return start(next)
  }

  // fromDoc: 문서 속 막대를 누른 것. 그 탭이 음악의 주인이 된다(맨 아래 막대나 단축키로 이어 틀 때는 주인이 그대로다). repeat: |반복 을 적은 막대.
  function toggle(name, fromDoc = true, repeat = false) {
    const same = name === current
    if (fromDoc && !same) setMode(savedMode, repeat)
    if (same && status === 'loading') return stop()
    if (same && status === 'ready' && !audio.paused) return audio.pause()
    const done = same && status !== 'error' ? play(turn) : start(name)
    if (fromDoc) onChange(name)
    return done
  }

  function toggleCurrent() {
    if (current !== null) return toggle(current, false)
  }

  function onClick(e) {
    const button = e.target.closest?.('.wiki-audio-toggle')
    if (!button) return
    const bar = button.closest('.wiki-audio')
    toggle(bar.dataset.audioName, !bar.classList.contains('now-playing'), bar.dataset.repeat === 'one')
  }

  function onInput(e) {
    if (!e.target.classList?.contains('wiki-audio-seek')) return
    if (e.target.closest('.wiki-audio').dataset.audioName !== current || status !== 'ready') return
    audio.currentTime = Number(e.target.value)
    paint()
  }

  // 화면이 새로 그려진 뒤, 새로 생긴 막대에 지금 상태를 다시 그린다.
  function refresh() {
    if (current !== null) paint()
  }

  // 재생 도중 깨진 곳을 만난 경우
  function onAudioError() {
    if (current === null || status !== 'ready') return
    status = 'error'
    paint()
    return advance()
  }

  const AUDIO_EVENTS = ['play', 'pause', 'timeupdate', 'durationchange', 'ended']

  function attach() {
    doc.addEventListener('click', onClick)
    doc.addEventListener('input', onInput)
    for (const name of AUDIO_EVENTS) audio.addEventListener(name, paint)
    audio.addEventListener('error', onAudioError)
    audio.addEventListener('ended', advance)
    const observer = new MutationObserver(refresh)
    observer.observe(doc.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      stop()
      doc.removeEventListener('click', onClick)
      doc.removeEventListener('input', onInput)
      for (const name of AUDIO_EVENTS) audio.removeEventListener(name, paint)
      audio.removeEventListener('error', onAudioError)
      audio.removeEventListener('ended', advance)
    }
  }

  return { attach, stop, toggle, toggleCurrent, skip, cycleMode, advance, refresh, onInput }
}
