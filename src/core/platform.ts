import { invoke, isTauri } from '@tauri-apps/api/core'
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager'

export const native = isTauri()
export const readClipboard = () => (native ? readText() : navigator.clipboard.readText())
export const copy = (text: string) =>
  native ? writeText(text) : navigator.clipboard.writeText(text)
export const mac = native && navigator.userAgent.includes('Macintosh')
export function resize(
  layout: 'launcher' | 'market' | 'editor' | 'http' | 'library',
  panelHeight = 0,
) {
  if (native) return invoke<void>('set_layout', { layout, panelHeight })
}
export const hide = () => native && invoke('hide_window')
export const shortcutReady = () =>
  native ? invoke<boolean>('shortcut_ready') : Promise.resolve(false)
export async function save(content: string) {
  if (native) return invoke<string | null>('save_json', { content })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  link.download = 'data.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  return link.download
}
