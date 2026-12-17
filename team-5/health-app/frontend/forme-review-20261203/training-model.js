// Synthetic session helpers. Loads are always stored in kg; conversion is display-only.
export const LB_PER_KG = 2.2046226218487757;
export const displayLoad = (kg, unit='kg') => kg == null ? '' : Math.round(kg * (unit === 'lb' ? LB_PER_KG : 1) * 10) / 10;
export const canonicalLoad = (value, unit='kg') => value === '' ? null : Number(value) / (unit === 'lb' ? LB_PER_KG : 1);
export const copyPlan = plan => plan.map(p => ({...p, sets:p.sets.map(s => ({...s}))}));
export const completedMoves = (plan, retained=[]) => copyPlan([...retained, ...plan].filter(p => p.sets.some(s => s.done))).map(p => ({...p, sets:p.sets.filter(s => s.done)}));

export function adjustSets(move, delta) {
  if (delta > 0 && move.sets.length < 12) {
    const last=move.sets.at(-1);
    move.sets.push({load:last?.load ?? null, reps:last?.reps ?? (move.timed?30:10), done:false});
    return true;
  }
  if (delta < 0 && move.sets.length > 1) {
    const index=move.sets.findLastIndex(s => !s.done);
    if(index >= 0) { move.sets.splice(index,1); return true; }
  }
  return false;
}

export function replaceMovement(plan, index, movement, retained) {
  const previous=plan[index];
  if(previous.id===movement.id)return false;
  const done=completedMoves([previous]);
  retained.push(...done);
  const remaining=Math.max(1,previous.sets.filter(s => !s.done).length);
  // A new exercise never inherits a different exercise's working weight.
  const bodyweight=['bodyweight_squat','reverse_lunge','glute_bridge','push_up','knee_push_up','wall_push_up','front_plank','side_plank','bird_dog','dead_bug','crunch','step_up','standing_calf_raise','pull_up','bear_crawl','jumping_jack'].includes(movement.id);
  const noLoad=['cardio','mobility'].includes(movement.mode)||['band_standing_row','band_lateral_walk'].includes(movement.id);
  const loadKind=noLoad?'notApplicable':bodyweight?'bodyweight':'external';
  const timed=['cardio','mobility'].includes(movement.mode)||['front_plank','side_plank','dumbbell_farmer_carry','bear_crawl'].includes(movement.id);
  plan[index]={id:movement.id, load:null, loadKind, unit:noLoad?'No weight recorded':bodyweight?'Bodyweight':'kg', timed,
    sets:Array.from({length:remaining},()=>({load:null,reps:timed?30:10,done:false}))};
  return true;
}
