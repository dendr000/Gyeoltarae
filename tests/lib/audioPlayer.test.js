// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { createAudioPlayer, followTab, formatTime } from '../../src/lib/audioPlayer.js'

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
  const onChange = vi.fn()
  const player = createAudioPlayer({ doc: { getElementsByClassName: () => bars }, audio, readAudio, makeUrl: (b) => `blob:${b}`, dropUrl, onChange })
  return { bars, audio, player, dropUrl, onChange }
}

describe('formatTime', () => {
  it('분:초, 한 시간이 넘으면 시:분:초', () => {
    expect([0, 9.9, 72, 3600, 3725].map(formatTime)).toEqual(['0:00', '0:09', '1:12', '1:00:00', '1:02:05'])
  })
  it('길이를 모르면 0:00', () => {
    expect([NaN, Infinity, undefined, -1].map(formatTime)).toEqual(['0:00', '0:00', '0:00', '0:00'])
  })
})

describe('followTab: 음악을 누른 탭 따라가기', () => {
  const tabs = (...ids) => ids.map((id) => ({ id }))
  it('다른 탭이 열리거나 닫히거나 순서가 바뀌어도 그대로다', () => {
    expect(followTab(tabs('가', '나'), tabs('가', '나', '다'), '나')).toBe('나')
    expect(followTab(tabs('가', '나'), tabs('나'), '나')).toBe('나')
    expect(followTab(tabs('가', '나'), tabs('나', '가'), '나')).toBe('나')
  })
  it('그 탭을 닫으면 null', () => {
    expect(followTab(tabs('가', '나'), tabs('가'), '나')).toBeNull()
    expect(followTab(tabs('나'), [], '나')).toBeNull()
  })
  it('문서 이름을 바꿔 탭 id 가 바뀌면 새 id 로 따라간다', () => {
    expect(followTab(tabs('가', '나'), tabs('가', '새이름'), '나')).toBe('새이름')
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

  it('막대가 화면에서 없어져도(다른 탭, 편집 모드) 이어진다', async () => {
    const { bars, audio, player } = setup(['가'])
    await player.toggle('가')
    bars.length = 0
    player.refresh()
    expect(audio.paused).toBe(false)
    expect(audio.src).toBe('blob:가')
  })

  it('완전히 끄면 소리와 파일을 버리고 꺼졌다고 알린다', async () => {
    const { bars, audio, player, dropUrl, onChange } = setup(['가'])
    await player.toggle('가')
    player.stop()
    expect([audio.paused, audio.src, bars[0].dataset.state]).toEqual([true, '', 'idle'])
    expect(dropUrl).toHaveBeenCalledWith('blob:가')
    expect(onChange.mock.calls).toEqual([['가'], [null]])
  })

  it('문서에서 재생을 누를 때만 주인 탭을 새로 정하고, 단축키·아래 막대로 이어 틀 때는 그대로 둔다', async () => {
    const { audio, player, onChange } = setup(['가'])
    await player.toggleCurrent()
    expect(audio.play).not.toHaveBeenCalled()
    await player.toggle('가')
    await player.toggleCurrent()
    expect(audio.paused).toBe(true)
    await player.toggleCurrent()
    expect(audio.paused).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    await player.toggle('가')
    expect(onChange).toHaveBeenCalledTimes(1)
    await player.toggle('가')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('다른 음악으로 바꿀 때는 꺼졌다고 알리지 않는다(아래 막대가 깜빡이지 않게)', async () => {
    const { player, onChange } = setup(['가', '나'])
    await player.toggle('가')
    await player.toggle('나')
    expect(onChange.mock.calls).toEqual([['가'], ['나']])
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
