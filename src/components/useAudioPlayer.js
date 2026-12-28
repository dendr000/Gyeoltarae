// Copyright (c) dendr000. MIT License.
// 문서 속 음악 재생기를 앱에 하나 붙이고, 보는 문서가 바뀌면 멈춘다. 동작은 lib/audioPlayer.js.
import { useEffect, useRef } from 'react'
import { getApi } from '../lib/api.js'
import { createAudioPlayer } from '../lib/audioPlayer.js'
import { base64ToBytes } from '../lib/fileEncoding.js'
import { useAppStore } from '../store/useAppStore.js'

export function useAudioPlayer() {
  const playerRef = useRef(null)
  useEffect(() => {
    const player = createAudioPlayer({
      doc: document,
      audio: new Audio(),
      readAudio: async (name) => base64ToBytes(await getApi().readAudio(useAppStore.getState().workspacePath, name)),
      makeUrl: (bytes) => URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })),
      dropUrl: (url) => URL.revokeObjectURL(url),
    })
    playerRef.current = player
    return player.attach()
  }, [])

  // 지금 보는 곳(작업 폴더·탭·문서·분류·자료·틀)을 한 줄로 나타낸 값
  const place = useAppStore((s) =>
    JSON.stringify([s.workspacePath, s.activeTabId, s.openPath, s.viewingCategory, s.viewingData?.type, s.viewingData?.name, s.viewingTemplate]),
  )
  useEffect(() => playerRef.current?.stop(), [place])
}
