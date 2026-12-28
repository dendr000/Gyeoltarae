// Reads a File's bytes as base64 (just the payload after the data URL's
// comma) — used wherever a dropped/picked file's raw content needs to cross
// the IPC boundary to the main process (see electron/main.js's
// images:importData). Shared by FileTree.jsx and ImageSidebar.jsx, which
// both accept image drops.
export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

// readFileAsBase64 의 반대: PC 에서 받은 base64 글자를 파일 내용으로 되돌린다.
export function base64ToBytes(base64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64)
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

// 이미지 공간에 넣을 수 있는 파일(이미지와 음악). Matches electron/fileSystem.js's IMAGE_EXTENSIONS + AUDIO_EXTENSIONS.
export const IMPORTABLE_IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|mp3)$/i
