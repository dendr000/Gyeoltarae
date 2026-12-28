// Copyright (c) dendr000. MIT License.
// 맨 아래 줄의 재생 막대. 문서 속 재생 막대와 같은 클래스(wiki-audio)를 써서 재생·위치·시간은 lib/audioPlayer.js 가 함께 그린다.
import { modeInfo } from '../lib/audioQueue.js'
import { useAppStore } from '../store/useAppStore.js'

// 단추를 눌러도 편집창의 커서가 그대로 있게 한다.
const keepFocus = (e) => e.preventDefault()

function IconButton({ icon, title, onClick }) {
  return (
    <button type="button" className="now-playing-button" title={title} aria-label={title} onMouseDown={keepFocus} onClick={onClick}>
      <span className={`now-playing-icon now-playing-icon-${icon}`} />
    </button>
  )
}

export function NowPlayingBar({ playing, mode, onSkip, onCycleMode, onStop }) {
  const switchTab = useAppStore((s) => s.switchTab)
  const { id, label, hint } = modeInfo(mode, playing.list !== null)
  const from = playing.list ? '같은 재생목록' : '같은 문서에 적힌 음악'
  const listLine = playing.list ? `재생목록: ${playing.list.title || '제목 없음'}\n` : ''
  return (
    <div key={playing.name} className="wiki-audio now-playing" data-audio-name={playing.name}>
      <IconButton icon="previous" title="이전 곡 (3초 넘게 들었으면 이 곡의 처음으로)" onClick={() => onSkip(-1)} />
      <button type="button" className="wiki-audio-toggle" onMouseDown={keepFocus}>
        <span className="wiki-audio-icon" />
      </button>
      <IconButton icon="next" title={`다음 곡 (${from})`} onClick={() => onSkip(1)} />
      <button type="button" className="wiki-audio-name" title={`${playing.name}\n${listLine}누르면 이 음악을 재생한 문서로 갑니다`} onMouseDown={keepFocus} onClick={() => switchTab(playing.tabId)}>
        {playing.name}
      </button>
      <input type="range" className="wiki-audio-seek" aria-label="재생 위치" min="0" step="any" defaultValue="0" />
      <span className="wiki-audio-time">0:00</span>
      <button type="button" className="now-playing-mode" title={`재생 방식: ${label}\n${hint}\n누르면 다음 방식으로 바뀝니다`} aria-label={`재생 방식: ${label}`} onMouseDown={keepFocus} onClick={onCycleMode}>
        <span className={`now-playing-icon now-playing-icon-${id}`} />
        <span className="now-playing-mode-label">{label}</span>
      </button>
      <IconButton icon="close" title="음악 끄기" onClick={onStop} />
    </div>
  )
}
