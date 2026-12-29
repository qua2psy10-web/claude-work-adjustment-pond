import type { ForestDesign } from '../calc/forest'
import type { GeneralDesign } from '../calc/general'
import type { OutletResult } from '../calc/outlet'
import { depthForVolume } from '../calc/structure'
import type { AppState } from '../types'
import { stageLevels, type StageLevel } from './levels'
import { pondDrawings, type PondDrawings } from './pond'
import { dischargeWorks, worksDrawings, type WorksDrawings } from './works'

export interface ProjectDrawings { levels: StageLevel[]; pond: PondDrawings | null; works: WorksDrawings | null }

// 入力と計算結果から、画面と PDF で使う図面をまとめて作る
export function projectDrawings(p: {
  state: AppState; forest: ForestDesign | null; general: GeneralDesign | null; outlet: OutletResult | null
}): ProjectDrawings {
  const { state, forest, general, outlet } = p
  const structure = state.structureInput
  const design = forest?.result ?? general?.result ?? null
  const exact = general?.result.exact ?? null
  const plan1 = general?.result.plan1 ?? null
  const levels = stageLevels({ structure, design, exact })
  const bedM = (design && depthForVolume(structure, design.sedimentM3)) ?? 0
  const works = dischargeWorks({
    bedM, structure, discharge: state.dischargeInput, exact, plan1Orifice: plan1?.orifice ?? null, outlet,
    spillway: design?.spillway ?? null,
    spillwayWidthM: forest?.input.spillwayWidthM ?? general?.input.spillwayWidthM ?? 0,
    shaft: outlet !== null && outlet.spillwayFlowM3s > 0,
    input: state.worksInput,
  })
  return { levels, pond: pondDrawings(structure, levels, bedM, works), works: worksDrawings(structure, levels, bedM, works) }
}
