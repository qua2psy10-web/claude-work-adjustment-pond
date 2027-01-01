import { useEffect, useMemo, useRef, useState } from 'react'
import { TabBar } from './components/TabBar'
import { ProjectBar, type Notice } from './components/ProjectBar'
import { BasicConditionsForm } from './components/forms/BasicConditionsForm'
import { ForestForm } from './components/forms/ForestForm'
import { GeneralForm } from './components/forms/GeneralForm'
import { HydrologyForm } from './components/forms/HydrologyForm'
import { StructureForm } from './components/forms/StructureForm'
import { DischargeForm } from './components/forms/DischargeForm'
import { OutletForm } from './components/forms/OutletForm'
import { Plan1DischargeForm } from './components/forms/Plan1DischargeForm'
import { ExactDischargeForm } from './components/forms/ExactDischargeForm'
import { ChibaFormsForm } from './components/forms/ChibaFormsForm'
import { TochigiFormForm } from './components/forms/TochigiFormForm'
import { buildTochigiForm } from './calc/tochigiForm'
import { ReportPreview } from './components/report/ReportPreview'
import { prefectureStandards } from './standards/ibaraki'
import { availablePeriods, customRowError, effectiveRegion, planPeriods } from './standards/customRainfall'
import { FOREST_STANDARDS } from './standards/forest'
import { GENERAL_STANDARDS } from './standards/general'
import { calcGeneral, checkGeneral, checkGeneralRelease, type GeneralDesign } from './calc/general'
import { calcForest, checkForestRelease, type ForestDesign } from './calc/forest'
import { depthForVolume, calcStructureResult } from './calc/structure'
import { poolErrors } from './calc/stages'
import { buildChibaForms } from './calc/chibaForms'
import { calcOutlet } from './calc/outlet'
import { calcDischargeResult, exactDischargeResult, plan1DischargeResult } from './calc/discharge'
import {
  autosave, defaultState, loadAutosave, MAX_FILE_BYTES, parseProject, projectFileName, serializeProject, type ParsedProject,
} from './project'
import { WorksForm } from './components/forms/WorksForm'
import { projectDrawings } from './drawings'
import { pondFigures } from './drawings/pond'
import { DrawingSvg } from './components/drawings/DrawingSvg'
import type { AppState, BasicConditions, HydrologyResult } from './types'
import type { StructureCalcResult } from './calc/structure'
import type { DischargeCalcResult } from './calc/discharge'

// 読み取れなかった項目があれば、読み込んだことと合わせて知らせる
function loadNotice(message: string, { invalid, missing }: ParsedProject): Notice {
  if (invalid.length > 0) {
    return { tone: 'warn', text: `${message}読み取れない値があったため、一部を初期値にしました。確認してください: ${invalid.join('、')}` }
  }
  if (missing.length > 0) {
    return { tone: 'warn', text: `${message}保存した後に追加された項目は初期値にしました。確認してください: ${missing.join('、')}` }
  }
  return { tone: 'info', text: message }
}

function restore(): { state: AppState; notice: Notice | null } {
  const saved = loadAutosave()
  if (!saved) return { state: defaultState(), notice: null }
  if (saved.error !== null) return { state: defaultState(), notice: { tone: 'error', text: `前回の入力を復元できませんでした。${saved.error}` } }
  return { state: saved.project.state, notice: loadNotice('前回の入力を復元しました。', saved.project) }
}

export default function App() {
  const [activeTab, setActiveTab] = useState(1)
  const [initial] = useState(restore)
  const [state, setState] = useState<AppState>(initial.state)
  const [notice, setNotice] = useState<Notice | null>(initial.notice)
  const [previous, setPrevious] = useState<AppState | null>(null)   // 新規・読み込みの直前の入力
  const [autosaveOk, setAutosaveOk] = useState(true)
  const [formKey, setFormKey] = useState(0)                         // 入力欄に残った途中の文字を捨てる

  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setAutosaveOk(autosave(state)) }, [state])

  const replaceState = (next: AppState, nextNotice: Notice | null) => {
    setPrevious(state)
    setState(next)
    setNotice(nextNotice)
    setActiveTab(1)
    setFormKey((k) => k + 1)
  }

  // 長い画面の下で切り替えたときも、次の画面を先頭から見せる
  const selectTab = (id: number) => {
    setActiveTab(id)
    const top = cardRef.current?.offsetTop ?? 0
    if (window.scrollY > top) window.scrollTo(0, top)
  }

  const openFile = async (file: File) => {
    const fail = (error: string) => setNotice({ tone: 'error', text: `「${file.name}」を開けませんでした。${error}` })
    if (file.size > MAX_FILE_BYTES) return fail('このアプリで保存した案件ファイルではありません。')
    let text: string
    try {
      text = await file.text()
    } catch {
      return fail('ファイルを読み取れません。')
    }
    const { project, error } = parseProject(text)
    if (error !== null) return fail(error)
    replaceState(project.state, { ...loadNotice(`「${file.name}」を開きました。`, project), canUndo: true })
  }

  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([serializeProject(state)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = projectFileName(state.basic.projectName)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)   // iPhone では保存の確認が出るため、長めに残す
  }

  const standard = prefectureStandards[state.basic.prefecture]
  const { rainfallRegion, customRainfall } = state.basic
  const region = useMemo(() => effectiveRegion({ prefecture: state.basic.prefecture, rainfallRegion, customRainfall }), [state.basic.prefecture, rainfallRegion, customRainfall])
  const rainfall = region?.coefficients
  const detailedRainfall = region?.detailed
  const periods = availablePeriods(state.basic)

  const isForest = state.basic.basis === 'forest'
  const { forest, forestErrors } = useMemo<{ forest: ForestDesign | null; forestErrors: string[] }>(() => {
    if (state.basic.basis !== 'forest') return { forest: null, forestErrors: [] }
    const { result, errors } = calcForest(state.forestInput, rainfall, state.basic.returnPeriodYears, FOREST_STANDARDS[state.basic.prefecture].rules)
    return { forest: result && { input: state.forestInput, result }, forestErrors: errors }
  }, [state.basic, state.forestInput, rainfall])

  const { basis, prefecture, returnPeriodYears, allowableDischargeM3s } = state.basic   // 案件名の入力では計算し直さない
  const { general, generalErrors } = useMemo<{ general: GeneralDesign | null; generalErrors: string[] }>(() => {
    if (basis === 'forest') return { general: null, generalErrors: [] }
    const input = state.generalInput
    const standard = GENERAL_STANDARDS[prefecture]
    const { result, errors } = calcGeneral({
      input, standard, rainfall, detailedRainfall,
      returnPeriod: returnPeriodYears,
      allowableDischargeM3s,
      concentrationTimeMin: state.hydrologyInput.concentrationTimeMin,
      structure: state.structureInput,
    })
    return {
      general: result && {
        input, result,
        checks: checkGeneral(standard, input.pondType, state.structureInput, result.requiredFreeboardM,
          { fillMaterial: input.fillMaterial, alternative: result.spillwayAlternative }),
      },
      generalErrors: errors,
    }
  }, [basis, prefecture, returnPeriodYears, allowableDischargeM3s, state.generalInput, state.hydrologyInput, state.structureInput, rainfall, detailedRainfall])

  // 流域面積は地表区分別面積の合計とする。雨水排水計画その１と茨城県の第10条では、計画確率年の許容放流量も計算で決まる。林地開発基準では流域面積・許容放流量・到達時間を基準から算定した値に置き換える
  const design = useMemo<AppState>(() => {
    if (state.basic.basis !== 'forest') {
      return {
        ...state,
        basic: {
          ...state.basic, basinAreaHa: general?.result.basinAreaHa ?? 0,
          allowableDischargeM3s: general?.result.plan1?.allowableM3s ?? general?.result.article10?.planAllowableM3s ?? state.basic.allowableDischargeM3s,
        },
      }
    }
    return {
      ...state,
      basic: {
        ...state.basic,
        basinAreaHa: forest?.result.basinAreaHa ?? 0,
        allowableDischargeM3s: forest?.result.allowableDischargeM3s ?? 0,
      },
      hydrologyInput: { concentrationTimeMin: forest?.result.concentrationTimeMin ?? 10 },
    }
  }, [state, forest, general])

  const changeBasic = (changed: BasicConditions) => setState((s) => {
    const basic: BasicConditions = prefectureStandards[changed.prefecture].forestOnly ? { ...changed, basis: 'forest' } : changed
    const next = { ...s, basic }
    const prefectureChanged = basic.prefecture !== s.basic.prefecture
    if (basic.basis === 'forest') {
      // 手入力の途中で式が欠けても、選んだ確率年は変えない（計算を止めて知らせる）
      const placeChanged = prefectureChanged || basic.rainfallRegion !== s.basic.rainfallRegion
      if (s.basic.basis !== 'forest' || (placeChanged && !planPeriods(basic).includes(basic.returnPeriodYears))) next.basic = { ...basic, returnPeriodYears: 30 }
    } else if (prefectureChanged || s.basic.basis === 'forest') {
      next.basic = { ...basic, returnPeriodYears: GENERAL_STANDARDS[basic.prefecture].standardReturnPeriod }
    }
    if (prefectureChanged) {
      // 堆砂量の区分は県ごとに異なるため既定に戻す
      next.generalInput = { ...s.generalInput, sedimentOption: '', sedimentYears: 0 }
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
    return general && {
      rainfallIntensityMmhr: general.result.criticalIntensityMmhr,
      peakFlowM3s: general.result.peakFlowM3s,
      requiredStorageM3: general.result.requiredStorageM3,
      criticalDurationMin: general.result.criticalDurationMin,
    }
  }, [isForest, forest, general])

  const structureResult = useMemo<StructureCalcResult | null>(() => {
    if (!hydrologyResult || poolErrors(state.structureInput).length > 0) return null
    return calcStructureResult({
      ...state.structureInput,
      requiredStorageM3: hydrologyResult.requiredStorageM3,
    })
  }, [state.structureInput, hydrologyResult])

  // 簡便式のオリフィスの敷高（設計堆砂面、池底から）
  const sedimentM3 = (forest ?? general)?.result.sedimentM3 ?? 0
  const orificeSillM = useMemo(() => depthForVolume(state.structureInput, sedimentM3) ?? 0, [state.structureInput, sedimentM3])

  const dischargeResult = useMemo<DischargeCalcResult | null>(() => {
    if (!structureResult || !(structureResult.waterDepthM > 0)) return null
    const exact = general?.result.exact
    if (exact) return exactDischargeResult(exact)
    if (general?.result.plan1) return plan1DischargeResult(general.result.plan1)
    const base = calcDischargeResult({
      ...state.dischargeInput,
      waterDepthM: structureResult.waterDepthM,
      sillM: orificeSillM,
      allowableDischargeM3s: design.basic.allowableDischargeM3s,
    })
    if (forest) return checkForestRelease(base, forest.result, state.structureInput, state.dischargeInput)
    return general ? checkGeneralRelease(base, general.result, state.structureInput, state.dischargeInput) : base
  }, [state.dischargeInput, state.structureInput, structureResult, forest, general, orificeSillM, design.basic.allowableDischargeM3s])

  const hasOutlet = general !== null
  const generalStandard = GENERAL_STANDARDS[state.basic.prefecture]
  const outlet = useMemo(() => {
    if (!general || !dischargeResult) return null
    const { exact, spillway } = general.result
    const { outlet: rule, surfaces } = generalStandard
    return calcOutlet({
      input: { ...state.outletInput, shaftSpillway: rule.shaftSpillway && state.outletInput.shaftSpillway },
      minDiameterMm: rule.minDiameterMm(general.input.areas[surfaces[0].key] ?? 0, state.outletInput.lengthM),
      airPipeMm: rule.airPipeMm(state.structureInput.waterDepthM),
      allowableM3s: design.basic.allowableDischargeM3s,
      dischargeM3s: dischargeResult.totalDischargeM3s,
      controlled: !exact || exact.orifices.length > 0,
      spillwayFlowM3s: spillway?.dischargeM3s ?? null,
    })
  }, [general, generalStandard, dischargeResult, state.outletInput, state.structureInput.waterDepthM, design.basic.allowableDischargeM3s])

  const isArticle10 = !isForest && state.generalInput.article10 && GENERAL_STANDARDS[state.basic.prefecture].article10 !== null
  const isPlan1 = !isForest && state.generalInput.storageMethod === 'plan1' && GENERAL_STANDARDS[state.basic.prefecture].plan1 !== null
  const hasForms = !isForest && state.basic.prefecture === 'chiba'
  const forms = useMemo(
    () => (hasForms && general ? buildChibaForms({ state: design, general, outlet }) : null),
    [hasForms, design, general, outlet],
  )

  const hasTochigiForm = isForest && state.basic.prefecture === 'tochigi'
  const tochigiForm = useMemo(
    () => (hasTochigiForm && forest ? buildTochigiForm({ state, forest, structure: structureResult, discharge: dischargeResult }) : null),
    [hasTochigiForm, state, forest, structureResult, dischargeResult],
  )

  const drawings = useMemo(() => projectDrawings({ state, forest, general, outlet }), [state, forest, general, outlet])

  const structureOk = general
    ? general.checks.freeboard.status !== 'ng' && general.checks.slope.status !== 'ng'
    : !forest || state.structureInput.freeboardM >= forest.result.requiredFreeboardM - 1e-9

  const tabs = [
    { id: 1, label: '① 基本条件', isValid: state.basic.projectName !== '' && design.basic.basinAreaHa > 0 && customRainfall.rows.every((_, i, rows) => customRowError(rows, i) === null) },
    { id: 2, label: '② 水文計算', isValid: hydrologyResult !== null },
    { id: 3, label: '③ 構造設計', isValid: structureResult ? structureResult.isCapacityOk && structureOk : null },
    { id: 4, label: '④ 放流設備', isValid: dischargeResult ? dischargeResult.isDischargeOk && outlet?.ok !== false : null },
    { id: 5, label: '⑤ 報告書', isValid: null },
    ...(hasForms || hasTochigiForm ? [{ id: 6, label: '⑥ 県の様式', isValid: null }] : []),
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <h1 className="text-base sm:text-lg font-bold text-gray-800">防災調整池 設計計算書作成システム</h1>
        <a href={`${import.meta.env.BASE_URL}manual.pdf`} target="_blank" rel="noopener"
          className="shrink-0 text-sm text-blue-600 underline pointer-coarse:min-h-11 pointer-coarse:inline-flex pointer-coarse:items-center">使い方</a>
      </header>
      <main className="max-w-5xl mx-auto py-3 sm:p-6">
        <ProjectBar
          notice={notice}
          autosaveOk={autosaveOk}
          onNew={() => replaceState(defaultState(), { tone: 'info', text: '新しい案件を始めました。', canUndo: true })}
          onOpen={openFile}
          onSave={saveFile}
          onUndo={() => previous && replaceState(previous, { tone: 'info', text: '直前の入力に戻しました。', canUndo: true })}
          onDismiss={() => setNotice(null)}
        />
        <div ref={cardRef} className="bg-white sm:rounded-lg shadow">
          <TabBar tabs={tabs} activeTab={activeTab} onSelect={selectTab} />
          <div className="p-4 sm:p-6" key={formKey}>
            {activeTab === 1 && (
              <div className="space-y-6">
                <BasicConditionsForm value={state.basic} standard={standard} onChange={changeBasic}
                  plan1AllowableM3s={isPlan1 ? general?.result.plan1?.allowableM3s ?? 0 : undefined}
                  isArticle10={isArticle10} />
                {!isForest && (
                  <GeneralForm
                    value={state.generalInput}
                    prefecture={state.basic.prefecture}
                    returnPeriodYears={state.basic.returnPeriodYears}
                    availableReturnPeriods={periods}
                    result={general?.result ?? null}
                    errors={generalErrors}
                    onChange={(generalInput) => setState((s) => ({ ...s, generalInput }))}
                  />
                )}
                {isForest && (
                  <ForestForm
                    value={state.forestInput}
                    prefecture={state.basic.prefecture}
                    returnPeriodYears={state.basic.returnPeriodYears}
                    availableReturnPeriods={periods}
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
                general={general}
                onChange={(hydrologyInput: any) => setState((s) => ({ ...s, hydrologyInput }))}
              />
            )}
            {activeTab === 3 && (
              <StructureForm
                value={state.structureInput}
                result={structureResult}
                requiredStorageM3={hydrologyResult?.requiredStorageM3 ?? 0}
                requiredFreeboardM={forest?.result.requiredFreeboardM}
                checks={general?.checks}
                onChange={(structureInput: any) => setState((s) => ({ ...s, structureInput }))}
              />
            )}
            {activeTab === 3 && drawings.pond && (
              <div className="space-y-4 border-t border-gray-200 pt-6 mt-6">
                <h3 className="text-sm font-semibold text-gray-700">図面（報告書の 6.1 と同じ図）</h3>
                {pondFigures(drawings.pond).map((f) => <DrawingSvg key={f.title} title={f.title} drawing={f.drawing} />)}
                {drawings.pond.notes.map((n) => <p key={n} className="text-xs text-gray-500">※ {n}</p>)}
                <p className="text-xs text-gray-500">縮尺は報告書に表示します。</p>
              </div>
            )}
            {activeTab === 4 && general?.result.exact && (
              <ExactDischargeForm
                value={state.generalInput}
                exact={general.result.exact}
                result={dischargeResult}
                waterDepthM={state.structureInput.waterDepthM}
                allowableDischargeM3s={design.basic.allowableDischargeM3s}
                isArticle10={isArticle10}
                onChange={(generalInput) => setState((s) => ({ ...s, generalInput }))}
              />
            )}
            {activeTab === 4 && general?.result.plan1 && (
              <Plan1DischargeForm
                value={state.generalInput}
                plan1={general.result.plan1}
                waterDepthM={state.structureInput.waterDepthM}
                onChange={(generalInput) => setState((s) => ({ ...s, generalInput }))}
              />
            )}
            {activeTab === 4 && !general?.result.exact && !general?.result.plan1 && (
              <DischargeForm
                value={state.dischargeInput}
                result={dischargeResult}
                waterDepthM={structureResult?.waterDepthM ?? 0}
                orificeSillM={orificeSillM}
                allowableDischargeM3s={design.basic.allowableDischargeM3s}
                onChange={(dischargeInput: any) => setState((s) => ({ ...s, dischargeInput }))}
              />
            )}
            {activeTab === 4 && hasOutlet && (
              <OutletForm
                value={state.outletInput}
                result={outlet}
                standard={generalStandard.outlet}
                hasSpillway={Boolean(general?.result.spillway)}
                onChange={(outletInput) => setState((s) => ({ ...s, outletInput }))}
              />
            )}
            {activeTab === 4 && drawings.works && (
              <div className="space-y-4 border-t border-gray-200 pt-6 mt-6">
                <h3 className="text-sm font-semibold text-gray-700">放流施設構造図（報告書の 6.2 と同じ図）</h3>
                {drawings.works.front && (
                  <WorksForm value={state.worksInput} works={drawings.works.model} canCalcOutlet={hasOutlet} onChange={(worksInput) => setState((s) => ({ ...s, worksInput }))} />
                )}
                {drawings.works.warnings.map((n) => <p key={n} className="text-sm text-amber-700 bg-amber-50 rounded p-3">{n}</p>)}
                {drawings.works.front && <DrawingSvg title="正面図（池側から見る）" drawing={drawings.works.front} />}
                {drawings.works.side && <DrawingSvg title="断面図" drawing={drawings.works.side} />}
                {drawings.works.spillway && <DrawingSvg title="余水吐 越流部正面図" drawing={drawings.works.spillway} />}
                {drawings.works.notes.map((n) => <p key={n} className="text-xs text-gray-500">※ {n}</p>)}
              </div>
            )}
            {activeTab === 5 && (
              <ReportPreview
                state={design}
                forest={forest}
                general={general}
                structureOk={structureOk}
                hydrologyResult={hydrologyResult}
                structureResult={structureResult}
                dischargeResult={dischargeResult}
                outlet={outlet}
                drawings={drawings}
              />
            )}
            {activeTab === 6 && hasTochigiForm && (
              <TochigiFormForm
                value={state.tochigiForm}
                projectName={state.basic.projectName}
                form={tochigiForm}
                isDam={state.forestInput.damType !== 'excavated'}
                totalDepthM={structureResult?.totalDepthM ?? null}
                onChange={(tochigiForm) => setState((s) => ({ ...s, tochigiForm }))}
              />
            )}
            {activeTab === 6 && hasForms && (
              <ChibaFormsForm
                value={state.formsInput}
                projectName={state.basic.projectName}
                forms={forms}
                isPlan1={isPlan1}
                isDam={state.generalInput.pondType !== 'excavated'}
                returnPeriods={periods}
                onChange={(formsInput) => setState((s) => ({ ...s, formsInput }))}
              />
            )}
          </div>
          <div className="sm:hidden flex gap-3 px-4 pb-4">
            {activeTab > 1 && (
              <button type="button" className="flex-1 min-h-11 border border-gray-300 rounded text-sm text-gray-700"
                onClick={() => selectTab(activeTab - 1)}>前へ</button>
            )}
            {activeTab < tabs.length && (
              <button type="button" className="flex-1 min-h-11 rounded text-sm font-medium text-white bg-blue-600"
                onClick={() => selectTab(activeTab + 1)}>次へ</button>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
