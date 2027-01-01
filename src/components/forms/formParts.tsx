import { useState, type ReactElement, type ReactNode } from 'react'
import { pdf, type DocumentProps } from '@react-pdf/renderer'
import { projectFileName } from '../../project'

// 県の様式の入力画面で共通に使う部品

export const cls = 'w-full border border-gray-300 rounded px-3 py-2 text-sm'

export function Field({ label, note, wide, children }: { label: string; note?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
      {note && <span className="block text-xs text-gray-500 mt-1">{note}</span>}
    </label>
  )
}

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="sm:border border-gray-200 rounded max-sm:border-t max-sm:pt-4 sm:p-4 space-y-4">
    <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
    {children}
  </section>
)
export const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>

// 様式の内容の確認と、PDFのダウンロード
export function FormOutput({ ready, contents, warnings, missing, filePrefix, projectName, create }: {
  ready: boolean; contents: string; warnings: string[]; missing: string[]; filePrefix: string; projectName: string
  create: () => ReactElement<DocumentProps>
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const download = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const blob = await pdf(create()).toBlob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${filePrefix}_${projectFileName(projectName).replace(/\.json$/, '.pdf')}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      console.error(e)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {!ready && <p className="text-sm text-amber-700 bg-amber-50 rounded p-3">①基本条件と③構造設計を入力すると、様式を出力できます。</p>}
      {ready && (
        <div className="bg-gray-50 rounded p-4 space-y-3 text-sm">
          <p className="text-gray-700">作成する様式: {contents}</p>
          {warnings.length > 0 && (
            <ul className="text-amber-700 list-disc pl-5 space-y-1">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          )}
          {missing.length > 0 && (
            <div className="text-gray-600">
              <p className="font-medium">空欄で出力される項目</p>
              <ul className="list-disc pl-5 space-y-1">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      {failed && <p className="text-sm text-red-600">PDFを作成できませんでした。通信状態を確認して、もう一度お試しください。</p>}
      <button type="button" disabled={!ready || busy} onClick={download}
        className="w-full py-3 rounded text-white font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 transition-colors">
        {busy ? 'PDF生成中...' : '様式PDFをダウンロード'}
      </button>
    </>
  )
}
