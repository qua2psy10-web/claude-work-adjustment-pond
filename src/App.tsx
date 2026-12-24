import { useState, useMemo } from 'react'
import { TabBar } from './components/TabBar'
import { BasicConditionsForm } from './components/forms/BasicConditionsForm'
import { ForestForm } from './components/forms/ForestForm'
import { HydrologyForm } from './components/forms/HydrologyForm'
import { StructureForm } from './components/forms/StructureForm'
import { DischargeForm } from './components/forms/DischargeForm'
import { ReportPreview } from './components/report/ReportPreview'
import { prefectureStandards } from './standards/ibaraki'
import { calcRequiredStorage } from './calc/hydrology'
import { calcForest, defaultForestInput, type ForestDesign } from './calc/forest'
import { calcStructureResult } from './calc/structure'
import { calcDischargeResult } from './calc/discharge'
import type { AppState, BasicConditions, HydrologyResult } from './types'
import type { StructureCalcResult } from './calc/structure'
import type { DischargeCalcResult } from './calc/discharge'

const defaultState: AppState = {
  basic: {
    basis: 'general',
    projectName: '',
    prefecture: 'ibaraki',
    rainfallRegion: 'mito',
    basinAreaHa: 0,
    landUse: 'residential_low',
    returnPeriodYears: 10,
    allowableDischargeM3s: 0,
  },
  forestInput: defaultForestInput(),
  hydrologyInput: { concentrationTimeMin: 30 },
  structureInput: {
    shape: 'trapezoidal',
    bottomWidthM: 5,
    poolLengthM: 20,
    waterDepthM: 2.0,
    slopeRatio: 1.5,
    lining: 'concrete',
    freeboardM: 0.3,
  },
  dischargeInput: {
    type: 'orifice',
    orificeDiameterM: 0.2,
    orificeCount: 1,
    weirLengthM: 1.0,
  },
}

export default function App() {
  const [activeTab, setActiveTab] = useState(1)
  const [state, setState] = useState<AppState>(defaultState)

  const standard = prefectureStandards[state.basic.prefecture]
  const rainfall = standard.rainfall.regions[state.basic.rainfallRegion]?.coefficients

  const isForest = state.basic.basis === 'forest'
  const { forest, forestErrors } = useMemo<{ forest: ForestDesign | null; forestErrors: string[] }>(() => {
    if (state.basic.basis !== 'forest') return { forest: null, forestErrors: [] }
    const { result, errors } = calcForest(state.forestInput, rainfall, state.basic.returnPeriodYears)
    return { forest: result && { input: state.forestInput, result }, forestErrors: errors }
  }, [state.basic, state.forestInput, rainfall])

  // 林地開発基準では流域面積・許容放流量・到達時間を基準から算定した値に置き換える
  const design = useMemo<AppState>(() => {
    if (state.basic.basis !== 'forest') return state
    return {
      ...state,
      basic: {
        ...state.basic,
        basinAreaHa: forest?.result.basinAreaHa ?? 0,
        allowableDischargeM3s: forest?.result.allowableDischargeM3s ?? 0,
      },
      hydrologyInput: { concentrationTimeMin: forest?.result.concentrationTimeMin ?? 10 },
    }
  }, [state, forest])

  const changeBasic = (basic: BasicConditions) => setState((s) => {
    const next = { ...s, basic }
    if (basic.basis === 'forest' && s.basic.basis !== 'forest') {
      next.basic = { ...basic, returnPeriodYears: 30 }
    }
    if (basic.prefecture !== s.basic.prefecture) {
      next.basic = {
        ...next.basic,
        rainfallRegion: Object.keys(prefectureStandards[basic.prefecture].rainfall.regions)[0],
      }
    }
    return next
  })

  const hydrologyResult = useMemo<HydrologyResult | null>(() => {
    if (isForest) {
      return forest && {
        rainfallIntensityMmhr: forest.result.criticalIntensityMmhr,
        peakFlowM3s: forest.result.peakDesignM3s,
        requiredStorageM3: forest.result.requiredStorageM3,
        criticalDurationMin: forest.result.criticalDurationMin,
      }
    }
    const coeff = rainfall?.[state.basic.returnPeriodYears]
    if (!coeff || state.basic.basinAreaHa <= 0) return null
    const runoffCoeff = standard.runoffCoefficients[state.basic.landUse]
    const res = calcRequiredStorage({
      basinAreaHa: state.basic.basinAreaHa,
      runoffCoefficient: runoffCoeff,
      allowableDischargeM3s: state.basic.allowableDischargeM3s,
      concentrationTimeMin: state.hydrologyInput.concentrationTimeMin,
      rainfall: coeff,
    })
    return {
      rainfallIntensityMmhr: res.rainfallIntensityMmhr,
      peakFlowM3s: res.peakFlowM3s,
      requiredStorageM3: res.requiredStorageM3,
      criticalDurationMin: res.criticalDurationMin,
    }
  }, [state.basic, state.hydrologyInput, standard, rainfall, isForest, forest])

  const structureResult = useMemo<StructureCalcResult | null>(() => {
    if (!hydrologyResult) return null
    return calcStructureResult({
      ...state.structureInput,
      requiredStorageM3: hydrologyResult.requiredStorageM3,
    })
  }, [state.structureInput, hydrologyResult])

  const dischargeResult = useMemo<DischargeCalcResult | null>(() => {
    if (!structureResult) return null
    return calcDischargeResult({
      ...state.dischargeInput,
      waterDepthM: structureResult.waterDepthM,
      allowableDischargeM3s: design.basic.allowableDischargeM3s,
    })
  }, [state.dischargeInput, structureResult, design.basic.allowableDischargeM3s])

  const freeboardOk = !forest || state.structureInput.freeboardM >= forest.result.requiredFreeboardM - 1e-9

  const tabs = [
    { id: 1, label: '① 基本条件', isValid: state.basic.projectName !== '' && design.basic.basinAreaHa > 0 },
    { id: 2, label: '② 水文計算', isValid: hydrologyResult !== null },
    { id: 3, label: '③ 構造設計', isValid: structureResult ? structureResult.isCapacityOk && freeboardOk : null },
    { id: 4, label: '④ 放流設備', isValid: dischargeResult?.isDischargeOk ?? null },
    { id: 5, label: '⑤ 報告書', isValid: null },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-6 py-3">
        <h1 className="text-lg font-bold text-gray-800">防災調整池 設計計算書作成システム</h1>
      </header>
      <main className="max-w-5xl mx-auto p-6">
        <div className="bg-white rounded-lg shadow">
          <TabBar tabs={tabs} activeTab={activeTab} onSelect={setActiveTab} />
          <div className="p-6">
            {activeTab === 1 && (
              <div className="space-y-6">
                <BasicConditionsForm value={state.basic} standard={standard} onChange={changeBasic} />
                {isForest && (
                  <ForestForm
                    value={state.forestInput}
                    prefecture={state.basic.prefecture}
                    result={forest?.result ?? null}
                    errors={forestErrors}
                    onChange={(forestInput) => setState((s) => ({ ...s, forestInput }))}
                  />
                )}
              </div>
            )}
            {activeTab === 2 && (
              <HydrologyForm
                value={design.hydrologyInput}
                basic={design.basic}
                forest={forest}
                result={hydrologyResult}
                standard={standard}
                onChange={(hydrologyInput: any) => setState((s) => ({ ...s, hydrologyInput }))}
              />
            )}
            {activeTab === 3 && (
              <StructureForm
                value={state.structureInput}
                result={structureResult}
                requiredStorageM3={hydrologyResult?.requiredStorageM3 ?? 0}
                requiredFreeboardM={forest?.result.requiredFreeboardM}
                onChange={(structureInput: any) => setState((s) => ({ ...s, structureInput }))}
              />
            )}
            {activeTab === 4 && (
              <DischargeForm
                value={state.dischargeInput}
                result={dischargeResult}
                waterDepthM={structureResult?.waterDepthM ?? 0}
                allowableDischargeM3s={design.basic.allowableDischargeM3s}
                onChange={(dischargeInput: any) => setState((s) => ({ ...s, dischargeInput }))}
              />
            )}
            {activeTab === 5 && (
              <ReportPreview
                state={design}
                forest={forest}
                freeboardOk={freeboardOk}
                hydrologyResult={hydrologyResult}
                structureResult={structureResult}
                dischargeResult={dischargeResult}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
