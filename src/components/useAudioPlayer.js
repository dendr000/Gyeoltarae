// Copyright (c) dendr000. MIT License.
// 문서 속 음악 재생기를 앱에 하나 붙이고, 지금 재생 중인 음악과 그것을 누른 탭을 알려 준다. 재생 동작은 lib/audioPlayer.js.
// 음악은 다른 탭이나 편집 모드로 가도 이어지고, 재생을 누른 탭을 닫거나 작업 폴더를 바꾸거나 음악 파일이 없어지면 꺼진다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { getApi } from '../lib/api.js'
import { createAudioPlayer, followTab } from '../lib/audioPlayer.js'
import { base64ToBytes } from '../lib/fileEncoding.js'
import { useAppStore } from '../store/useAppStore.js'

export function useAudioPlayer() {
  const playerRef = useRef(null)
  const [playing, setPlaying] = useState(null) // { name, tabId } 또는 null

  useEffect(() => {
    let now = null
    const update = (next) => {
      now = next
      setPlaying(next)
    }
    const player = createAudioPlayer({
      doc: document,
      audio: new Audio(),
      readAudio: async (name) => base64ToBytes(await getApi().readAudio(useAppStore.getState().workspacePath, name)),
      makeUrl: (bytes) => URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })),
      dropUrl: (url) => URL.revokeObjectURL(url),
      onChange: (name) => update(name === null ? null : { name, tabId: useAppStore.getState().activeTabId }),
    })
    playerRef.current = player
    const detach = player.attach()
    const unsubscribe = useAppStore.subscribe((s, prev) => {
      if (now === null) return
      const fileGone = s.imageIndex !== prev.imageIndex && !s.imageIndex[now.name]
      const tabId = s.tabs === prev.tabs ? now.tabId : followTab(prev.tabs, s.tabs, now.tabId)
      if (s.workspacePath !== prev.workspacePath || fileGone || tabId === null) player.stop()
      else if (tabId !== now.tabId) update({ ...now, tabId })
    })
    return () => {
      unsubscribe()
      detach()
    }
  }, [])

  const toggleAudio = useCallback(() => playerRef.current?.toggleCurrent(), [])
  const stopAudio = useCallback(() => playerRef.current?.stop(), [])
  return { playing, toggleAudio, stopAudio }
}
