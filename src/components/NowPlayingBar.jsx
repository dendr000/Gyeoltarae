// Copyright (c) dendr000. MIT License.
// 맨 아래 줄의 재생 막대. 문서 속 재생 막대와 같은 클래스(wiki-audio)를 써서 재생·위치·시간은 lib/audioPlayer.js 가 함께 그린다.
import { useAppStore } from '../store/useAppStore.js'

// 단추를 눌러도 편집창의 커서가 그대로 있게 한다.
const keepFocus = (e) => e.preventDefault()

export function NowPlayingBar({ playing, onStop }) {
  const switchTab = useAppStore((s) => s.switchTab)
  return (
    <div key={playing.name} className="wiki-audio now-playing" data-audio-name={playing.name}>
      <button type="button" className="wiki-audio-toggle" onMouseDown={keepFocus}>
        <span className="wiki-audio-icon" />
      </button>
      <button type="button" className="wiki-audio-name" title={`${playing.name}\n누르면 이 음악을 재생한 문서로 갑니다`} onMouseDown={keepFocus} onClick={() => switchTab(playing.tabId)}>
        {playing.name}
      </button>
      <input type="range" className="wiki-audio-seek" aria-label="재생 위치" min="0" step="any" defaultValue="0" />
      <span className="wiki-audio-time">0:00</span>
      <button type="button" className="now-playing-close" title="음악 끄기" aria-label="음악 끄기" onMouseDown={keepFocus} onClick={onStop}>
        <span className="now-playing-close-icon" />
      </button>
    </div>
  )
}
