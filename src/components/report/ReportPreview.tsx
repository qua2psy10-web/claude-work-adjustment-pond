import { PDFDownloadLink } from '@react-pdf/renderer'
import { PondReportPDF } from '../../pdf/PondReportPDF'
import { projectFileName } from '../../project'
import type { ProjectDrawings } from '../../drawings'
import type { AppState, HydrologyResult } from '../../types'
import type { ForestDesign } from '../../calc/forest'
import type { CheckStatus, GeneralDesign } from '../../calc/general'
import type { StructureCalcResult } from '../../calc/structure'
import type { DischargeCalcResult } from '../../calc/discharge'
import type { OutletResult } from '../../calc/outlet'

interface Props {
  state: AppState
  forest: ForestDesign | null
  general: GeneralDesign | null
  structureOk: boolean
  hydrologyResult: HydrologyResult | null
  structureResult: StructureCalcResult | null
  dischargeResult: DischargeCalcResult | null
  outlet: OutletResult | null
  drawings: ProjectDrawings
}

const standardCheck = (label: string, status: CheckStatus) => ({
  label: { ok: `${label}（基準OK）`, ng: `${label}（基準を満たしていません）`, unconfirmed: `${label}（県の規定を確認してください）`, none: `${label}（県の資料に数値の規定なし。設計者が確認してください）` }[status],
  ok: status !== 'ng',
  unconfirmed: status === 'unconfirmed' || status === 'none',
})

export function ReportPreview({ state, forest, general, structureOk, hydrologyResult, structureResult, dischargeResult, outlet, drawings }: Props) {
  const allOk = structureResult?.isCapacityOk && dischargeResult?.isDischargeOk && structureOk && outlet?.ok !== false

  const checks: { label: string; ok: boolean; unconfirmed?: boolean }[] = [
    { label: '基本条件', ok: state.basic.projectName !== '' && state.basic.basinAreaHa > 0 },
    { label: '水文計算', ok: hydrologyResult !== null },
    { label: '構造設計（容量OK）', ok: structureResult?.isCapacityOk === true },
    ...(forest ? [{ label: '天端高（余裕高OK）', ok: structureOk }] : []),
    ...(general ? [standardCheck('余裕高', general.checks.freeboard.status), standardCheck('法面勾配', general.checks.slope.status)] : []),
    { label: '放流設備（放流量OK）', ok: dischargeResult?.isDischargeOk === true },
    ...(outlet ? [{ label: outlet.ok ? '放流管（口径OK）' : '放流管（口径不足）', ok: outlet.ok }] : []),
  ]

  const fileName = `調整池設計計算書_${projectFileName(state.basic.projectName).replace(/\.json$/, '.pdf')}`

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-gray-700">報告書出力</h2>
      <div className="bg-gray-50 rounded p-4 space-y-2">
        <h3 className="text-sm font-medium text-gray-700 mb-3">チェック状況</h3>
        {checks.map(({ label, ok, unconfirmed }) => (
          <div key={label} className="flex items-center gap-2 text-sm">
            <span className={unconfirmed ? 'text-amber-600' : ok ? 'text-green-600' : 'text-red-500'}>{unconfirmed ? '！' : ok ? '✓' : '✗'}</span>
            <span className={ok ? 'text-gray-700' : 'text-red-600'}>{label}</span>
          </div>
        ))}
      </div>
      {!allOk && (
        <p className="text-sm text-amber-600 bg-amber-50 rounded p-3">
          NG項目があります。PDFは出力できますが、エラー箇所を確認してください。
        </p>
      )}
      <PDFDownloadLink
        document={
          <PondReportPDF
            state={state}
            forest={forest}
            general={general}
            hydrologyResult={hydrologyResult}
            structureResult={structureResult}
            dischargeResult={dischargeResult}
            outlet={outlet}
            drawings={drawings}
          />
        }
        fileName={fileName}
      >
        {({ loading }) => (
          <button
            className="w-full py-3 rounded text-white font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 transition-colors"
            disabled={loading}
          >
            {loading ? 'PDF生成中...' : '📄 報告書PDFをダウンロード'}
          </button>
        )}
      </PDFDownloadLink>
    </div>
  )
}
