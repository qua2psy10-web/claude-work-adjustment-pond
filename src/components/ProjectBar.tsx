import { useRef } from 'react'

export interface Notice { text: string; tone: 'info' | 'warn' | 'error'; canUndo?: boolean }

interface Props {
  notice: Notice | null
  autosaveOk: boolean
  onNew: () => void
  onOpen: (file: File) => void
  onSave: () => void
  onUndo: () => void
  onDismiss: () => void
}

const TONES: Record<Notice['tone'], string> = {
  info: 'bg-blue-50 text-blue-800', warn: 'bg-amber-50 text-amber-800', error: 'bg-red-50 text-red-700',
}
const buttonCls = 'border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-700 bg-white whitespace-nowrap max-sm:flex-1 max-sm:px-1 pointer-coarse:min-h-11 hover:bg-gray-50'

export function ProjectBar({ notice, autosaveOk, onNew, onOpen, onSave, onUndo, onDismiss }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div className="mb-4 space-y-2 max-sm:px-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonCls} onClick={onNew}>新規</button>
        <button type="button" className={buttonCls} onClick={() => fileRef.current?.click()}>ファイルを開く</button>
        <button type="button" className={buttonCls} onClick={onSave}>ファイルに保存</button>
        <input ref={fileRef} type="file" accept=".json,application/json" aria-label="案件ファイル" className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''       // 同じファイルをもう一度選べるようにする
            if (file) onOpen(file)
          }} />
        <span className={`text-xs ${autosaveOk ? 'text-gray-500' : 'text-red-600'}`}>
          {autosaveOk
            ? '入力内容はこのブラウザに自動で保存されます（外部には送信しません）'
            : 'このブラウザでは自動保存できません。「ファイルに保存」を使ってください'}
        </span>
      </div>
      {notice && (
        <div role="status" className={`flex items-center gap-3 rounded px-3 py-2 text-sm ${TONES[notice.tone]}`}>
          <span className="flex-1">{notice.text}</span>
          {notice.canUndo && <button type="button" className="underline whitespace-nowrap pointer-coarse:min-h-11" onClick={onUndo}>元に戻す</button>}
          <button type="button" className="whitespace-nowrap pointer-coarse:min-h-11" onClick={onDismiss}>閉じる</button>
        </div>
      )}
    </div>
  )
}
