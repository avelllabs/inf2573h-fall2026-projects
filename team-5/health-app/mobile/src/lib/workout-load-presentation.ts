import { externalLoadEquipment, type LoadMetadata } from '../../../shared/workout-load';
import type { Exercise } from '../../../shared/exercises';

export function loadBasisLabel(basis: LoadMetadata['basis'], language: 'en' | 'zh' = 'en'): string {
  const labels = {
    per_dumbbell: ['per dumbbell', '每只哑铃'],
    total_external: ['total external', '外部总重量'],
    machine_stack: ['machine display', '器械显示重量'],
  };
  return labels[basis][language === 'zh' ? 1 : 0];
}

export function loadSourceLabel(source: LoadMetadata['source'], language: 'en' | 'zh' = 'en'): string {
  const labels = {
    user: ['Confirmed by you', '由你确认'],
    completed_history: ['Previous completed load', '上次实际完成重量'],
    coach_estimate: ['Adjustable starting suggestion', '可调整的起始建议'],
    minimum_setting: ['Choose the starting setting', '选择起始档位'],
    clarification: ['Confirm before loading', '负重前确认'],
  };
  return labels[source][language === 'zh' ? 1 : 0];
}

/** The caller supplies a display-unit value; never infer a legacy number's basis. */
export function loadDescription(value: number | null, load: LoadMetadata | null | undefined, language: 'en' | 'zh' = 'en', unit = 'kg'): string {
  const zh = language === 'zh';
  if (value === null) return load ? `${loadSourceLabel(load.source, language)}: ${load.guidance}` : (zh ? '重量未设置；负重前确认合适的档位或无负重替代动作。' : 'Weight not set; confirm a setting or an unloaded alternative before loaded work.');
  if (!load) return value === 0 ? `0 ${unit} · ${zh ? '无外部负重' : 'no external load'}` : `${value} ${unit} · ${zh ? '重量口径未记录' : 'basis not recorded'}`;
  return `${value} ${unit} ${loadBasisLabel(load.basis, language)} · ${loadSourceLabel(load.source, language)}${load.equipmentInstance ? ` · ${load.equipmentInstance}` : ''}`;
}

export function exerciseLoadDescription(value: number | null, load: LoadMetadata | null | undefined,
  exercise: Pick<Exercise, 'trainingMode' | 'equipmentIds'> | undefined, language: 'en' | 'zh' = 'en', unit = 'kg'): string {
  if (value !== null || load) return loadDescription(value, load, language, unit);
  const zh = language === 'zh';
  if (exercise?.equipmentIds.includes('resistance_band')) return zh ? '弹力带阻力见动作说明；不换算为 kg。' : 'Band resistance: follow the activity guidance; not a kg load.';
  if (exercise?.trainingMode === 'cardio') return zh ? '有氧强度与器械档位见动作说明；不使用 kg 负重。' : 'Cardio effort and settings: follow the activity guidance; no kg load.';
  if (exercise && !externalLoadEquipment(exercise.equipmentIds)) return zh ? '自重动作；未设置额外负重。' : 'Bodyweight movement; no added load specified.';
  return loadDescription(value, load, language, unit);
}
