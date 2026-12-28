// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { createAudioPlayer, formatTime } from '../../src/lib/audioPlayer.js'

// 화면 대신 쓰는 가짜 재생 막대와 가짜 재생기. 진짜 소리 재생은 숨긴 앱 창에서 따로 확인했다(docs/features/audio.md).
function bar(name) {
  const attrs = {}
  const button = { getAttribute: (k) => attrs[k], setAttribute: (k, v) => (attrs[k] = v) }
  const parts = { '.wiki-audio-toggle': button, '.wiki-audio-seek': {}, '.wiki-audio-time': { firstChild: { nodeValue: '0:00' } } }
  const el = { dataset: { audioName: name, state: 'idle' }, querySelector: (s) => parts[s] }
  return Object.assign(el, { seek: parts['.wiki-audio-seek'], time: () => parts['.wiki-audio-time'].firstChild.nodeValue, label: () => attrs['aria-label'] })
}

function setup(names, { readAudio = async (name) => name, playError = null } = {}) {
  const bars = names.map(bar)
  const audio = {
    paused: true, currentTime: 0, duration: 125, src: '',
    play: vi.fn(async () => {
      if (playError) throw Object.assign(new Error('x'), { name: playError })
      audio.paused = false
    }),
    pause: vi.fn(() => { audio.paused = true }),
    removeAttribute: () => { audio.src = '' },
    load: () => {},
  }
  const dropUrl = vi.fn()
  const player = createAudioPlayer({ doc: { getElementsByClassName: () => bars }, audio, readAudio, makeUrl: (b) => `blob:${b}`, dropUrl })
  return { bars, audio, player, dropUrl }
}

describe('formatTime', () => {
  it('분:초, 한 시간이 넘으면 시:분:초', () => {
    expect([0, 9.9, 72, 3600, 3725].map(formatTime)).toEqual(['0:00', '0:09', '1:12', '1:00:00', '1:02:05'])
  })
  it('길이를 모르면 0:00', () => {
    expect([NaN, Infinity, undefined, -1].map(formatTime)).toEqual(['0:00', '0:00', '0:00', '0:00'])
  })
})

describe('문서 속 음악 재생', () => {
  it('누르면 그 음악만 재생 중으로 보이고 시간이 나온다', async () => {
    const { bars, audio, player } = setup(['가', '나'])
    await player.toggle('가')
    expect(audio.src).toBe('blob:가')
    expect(bars.map((b) => b.dataset.state)).toEqual(['playing', 'idle'])
    expect(bars[0].time()).toBe('0:00 / 2:05')
    expect(bars[0].label()).toBe('일시정지')
    expect([bars[0].seek.disabled, bars[1].seek.disabled]).toEqual([false, true])
  })

  it('다시 누르면 멈추고, 또 누르면 파일을 다시 읽지 않고 이어서 재생한다', async () => {
    const readAudio = vi.fn(async () => 'x')
    const { audio, player } = setup(['가'], { readAudio })
    await player.toggle('가')
    await player.toggle('가')
    expect(audio.paused).toBe(true)
    await player.toggle('가')
    expect(audio.paused).toBe(false)
    expect(readAudio).toHaveBeenCalledTimes(1)
  })

  it('다른 음악을 누르면 앞의 것은 멈추고 메모리에서 버린다', async () => {
    const { bars, audio, player, dropUrl } = setup(['가', '나'])
    await player.toggle('가')
    await player.toggle('나')
    expect(audio.src).toBe('blob:나')
    expect(dropUrl).toHaveBeenCalledWith('blob:가')
    expect(bars.map((b) => b.dataset.state)).toEqual(['idle', 'playing'])
  })

  it('늦게 도착한 앞 음악은 버린다', async () => {
    const waiting = {}
    const { audio, player } = setup(['가', '나'], { readAudio: (name) => new Promise((done) => { waiting[name] = () => done(name) }) })
    const first = player.toggle('가')
    const second = player.toggle('나')
    waiting.나()
    await second
    waiting.가()
    await first
    expect(audio.src).toBe('blob:나')
    expect(audio.play).toHaveBeenCalledTimes(1)
  })

  it('화면이 새로 그려져도 막대가 남아 있으면 이어지고 상태를 다시 보여 준다', async () => {
    const { bars, audio, player } = setup(['가'])
    await player.toggle('가')
    audio.currentTime = 61
    bars[0] = bar('가')
    player.refresh()
    expect(audio.paused).toBe(false)
    expect(bars[0].dataset.state).toBe('playing')
    expect(bars[0].time()).toBe('1:01 / 2:05')
  })

  it('막대가 화면에서 없어지면 멈춘다', async () => {
    const { bars, audio, player } = setup(['가'])
    await player.toggle('가')
    bars[0] = bar('나')
    player.refresh()
    expect(audio.paused).toBe(true)
    expect(audio.src).toBe('')
  })

  it('파일을 못 읽거나 재생할 수 없으면 알려 주고, 다시 누르면 다시 시도한다', async () => {
    const readAudio = vi.fn(async () => { throw new Error('없음') })
    const missing = setup(['가'], { readAudio })
    await missing.player.toggle('가')
    expect(missing.bars[0].time()).toBe('재생할 수 없음')
    await missing.player.toggle('가')
    expect(readAudio).toHaveBeenCalledTimes(2)
    const broken = setup(['가'], { playError: 'NotSupportedError' })
    await broken.player.toggle('가')
    expect(broken.bars[0].dataset.state).toBe('error')
  })

  it('폰이 소리를 막으면 한 번 더 누르라고 알린다', async () => {
    const { bars, player } = setup(['가'], { playError: 'NotAllowedError' })
    await player.toggle('가')
    expect(bars[0].time()).toBe('한 번 더 누르세요')
  })

  it('재생 중인 막대에서만 위치를 옮긴다', async () => {
    const { bars, audio, player } = setup(['가', '나'])
    await player.toggle('가')
    const drag = (el, value) => player.onInput({ target: { value, classList: { contains: () => true }, closest: () => el } })
    drag(bars[1], '50')
    expect(audio.currentTime).toBe(0)
    drag(bars[0], '90')
    expect(audio.currentTime).toBe(90)
  })
})
