// Copyright (c) dendr000. MIT License.
// 문서 속 음악 재생기를 앱에 하나 붙이고, 지금 재생 중인 음악과 그것을 누른 탭을 알려 준다. 재생 동작은 lib/audioPlayer.js.
// 음악은 다른 탭이나 편집 모드로 가도 이어지고, 재생을 누른 탭을 닫거나 작업 폴더를 바꾸거나 음악 파일이 없어지면 꺼진다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { getApi } from '../lib/api.js'
import { createAudioPlayer, followTab } from '../lib/audioPlayer.js'
import { loadAudioMode, pickList, saveAudioMode } from '../lib/audioQueue.js'
import { base64ToBytes } from '../lib/fileEncoding.js'
import { parseWikiText } from '../lib/wikiParser.js'
import { useAppStore } from '../store/useAppStore.js'

const namesIn = (root) => [...root.querySelectorAll('.wiki-audio')].map((el) => el.dataset.audioName)

// 탭의 문서(list 가 있으면 그 재생목록)에 적힌 음악 이름들(보이는 순서). 틀 안의 음악까지 화면과 똑같이 세려고 문서를 한 번 그려 본다. 곡을 넘길 때만 부른다.
function audioNamesInTab(tabId, list, current) {
  const s = useAppStore.getState()
  const text = tabId === s.activeTabId ? s.rawText : s.tabs.find((t) => t.id === tabId)?.rawText
  const { html } = parseWikiText(text ?? '', { dataIndex: s.dataIndex, templateIndex: s.templateIndex, docIndex: s.docIndex, imageIndex: s.imageIndex })
  const page = new DOMParser().parseFromString(html, 'text/html')
  if (!list) return namesIn(page)
  return pickList([...page.querySelectorAll('.wiki-playlist')].map((el) => ({ title: el.dataset.title, names: namesIn(el) })), list, current)
}

export function useAudioPlayer() {
  const playerRef = useRef(null)
  const [playing, setPlaying] = useState(null) // { name, tabId, list } 또는 null. list 는 재생목록에서 틀었을 때만
  const [mode, setMode] = useState(loadAudioMode)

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
      getNames: (list, current) => (now === null ? [] : audioNamesInTab(now.tabId, list, current)),
      mode: loadAudioMode(),
      onMode: setMode,
      onAdvance: (name) => update({ ...now, name }),
      onChange: (name, list) => update(name === null ? null : { name, list, tabId: useAppStore.getState().activeTabId }),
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
  const skipAudio = useCallback((step) => playerRef.current?.skip(step), [])
  const cycleAudioMode = useCallback(() => saveAudioMode(playerRef.current.cycleMode()), [])
  return { playing, mode, toggleAudio, stopAudio, skipAudio, cycleAudioMode }
}
