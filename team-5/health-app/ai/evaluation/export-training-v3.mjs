// Produce source-bound review rows; XLSX layout is authored separately with artifact-tool.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const missing = 'Not provided';
const shortDate = value => /^2026-\d{2}-\d{2}$/.test(value) ? value.slice(5) : value;
const catalogSource = 'health-app/data/exercises/catalog.json';
const catalogPath = fileURLToPath(new URL('../../data/exercises/catalog.json', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const numberWords = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const number = text => numberWords[String(text).toLowerCase()] ?? Number(text);
const sentences = text => clean(text).split(/(?<=[.!?])\s+/);

/** Enrichment is bound to the catalog bytes used by the original model run. */
export function verifiedCatalog(manifest, bytes = fs.readFileSync(catalogPath)) {
  const source = manifest.sources?.find(s => s.file.replaceAll('\\', '/') === catalogSource);
  if (!source || source.sha256 !== sha256(bytes)) throw new Error('Exercise catalog does not match the original manifest source hash.');
  const catalog = JSON.parse(bytes.toString());
  if (!catalog.catalogVersion || !Array.isArray(catalog.exercises) || !Array.isArray(catalog.equipment)) throw new Error('Invalid exercise catalog.');
  return catalog;
}

function catalogEntry(item, catalog) {
  const e = item.exercise;
  return e && catalog && e.catalog_version === catalog.catalogVersion
    ? catalog.exercises.find(entry => entry.id === e.exercise_id) : undefined;
}

const equipmentTerms = [
  { name: 'dumbbell', plural: 'dumbbells', ids: ['dumbbells'], re: /\bdumbbells?\b/i },
  { name: 'barbell', ids: ['barbell'], re: /\bbarbell\b/i },
  { name: 'bench', ids: ['bench'], re: /\bbench\b/i },
  { name: 'chair', ids: ['chair'], re: /\bchair\b/i },
  { name: 'wall', ids: [], re: /\bwall\b/i },
  { name: 'mat', ids: ['mat'], re: /\bmat\b/i },
  { name: 'band', ids: ['resistance_band'], re: /\b(?:band|tube)\b/i },
  { name: 'anchor', ids: [], re: /\banchor\b/i },
  { name: 'bike', ids: ['stationary_bike'], re: /\b(?:bike|bicycle)\b/i },
  { name: 'treadmill', ids: ['treadmill'], re: /\btreadmill\b/i },
];
function equipmentText(item, catalog, instructions) {
  const entry = catalogEntry(item, catalog);
  const ids = entry?.equipmentIds ?? [];
  const required = entry
    ? (ids.length ? ids.map(id => catalog.equipment.find(e => e.id === id)?.nameEn ?? id).join(' + ') : 'none dedicated') + ' (catalog)'
    : 'Not provided (no exact catalog link)';
  const text = clean(item.label + '. ' + item.details);
  const clauses = sentences(text);
  const extra = [];
  for (const term of equipmentTerms) {
    if (!term.re.test(text)) continue;
    const clause = clauses.find(c => term.re.test(c) && !c.startsWith(item.label + '.')) ?? clauses.find(c => term.re.test(c));
    const qualified = /\b(?:no|not|without|optional(?:ly)?|if|instead|or)\b/i.test(clause);
    const variant = term.name === 'band' && /\b(?:loop|flat|tube|handles)\b/i.test(text);
    if (!ids.some(id => term.ids.includes(id)) || qualified || variant) {
      const next = clauses[clauses.indexOf(clause) + 1];
      extra.push(clause + (/^This is optional\b/i.test(next ?? '') ? ' ' + next : ''));
    }
  }
  // The shared band equipment label includes an anchor even for lateral walks.
  // Preserve explicit no-anchor wording separately, rather than silently fixing either source.
  if (ids.includes('resistance_band')) {
    const noAnchor = sentences(instructions).find(s => /\bno\b[^.!?]{0,45}\banchor\b[^.!?]{0,20}\brequired\b|\bwithout an? anchor\b/i.test(s));
    if (noAnchor) extra.push(noAnchor);
  }
  return 'equipment: ' + required + (extra.length ? '; output: "' + [...new Set(extra)].join(' ') + '"' : '');
}

function roleText(item, planRoles) {
  const text = clean(item.details);
  const normalized = text.replace(/\b(one|two|three|four|five)\b/gi, word => String(number(word)));
  const out = [];
  if (timedPhases(item) && item.exercise?.sets == null) return 'timed phases; sets not prescribed';
  // A timed warm-up block is an activity/phase, not a prescribed warm-up set.
  const phase = (/\bwarm[- ]?up\b/i.test(item.label) || item.exercise?.sets == null && /\bwarm[- ]?up\b/i.test(text) && /\b\d+\s*(?:minutes?|min)\b/i.test(text)) && !/\bwarm[- ]?up sets?\b/i.test(item.label + ' ' + text);
  const warm = normalized.match(/\b(\d+)\s+(?:light\s+|easy\s+)?warm[- ]?up sets?(?:\s+of\s+(\d+(?:[–-]\d+)?)\s+(?:reps?|repetitions))?/i);
  const workReps = normalized.match(/\b(\d+)\s*[x×]\s*(\d+(?:[–-]\d+)?)\s+working reps?\b/i);
  const work = normalized.match(/\b(\d+)\s+(?:working|work)\s+sets?\s+of\s+(\d+(?:[–-]\d+)?)\s+(?:reps?|repetitions)/i)
    ?? workReps
    ?? normalized.match(/\bbefore the working sets,\s*then\s+(\d+)\s*[x×]\s*(\d+(?:[–-]\d+)?)/i)
    ?? normalized.match(/\b(\d+)\s+(?:working|work)\s+sets?\b/i);
  const warmStart = normalized.search(/\b(?:\d+\s+(?:light\s+|easy\s+)?)?warm[- ]?up\b/i);
  const warmScope = warmStart < 0 ? '' : sentences(normalized.slice(warmStart))[0].split(/[,;]|\bthen\b|\bworking\b/i)[0];
  const warmLoad = warmScope.match(/\b\d+(?:\.\d+)?\s*kg(?:\s+(?:per (?:hand|dumbbell)|total))?/i)?.[0];
  const unloaded = /\b(?:unloaded|without weights|no weights)\b/i.test(warmScope);
  const warmLoadText = warmLoad ? warmLoad + ' (text)' : unloaded ? 'unloaded (text)' : 'kg not separately stated';
  if (phase) out.push('warm-up activity/phase (text)');
  if (warm) {
    out.push('warm-up sets (text): ' + warm[1] + (warm[2] ? '×' + warm[2] : '; reps not stated') + '; ' + warmLoadText);
  }
  else if (/\bwarm[- ]?up sets?\b/i.test(text)) out.push('warm-up sets mentioned; count/reps/kg not stated');
  else if (!phase && /\bwarm[- ]?up\b/i.test(text)) out.push('warm-up mentioned; sets/reps not stated; ' + warmLoadText);
  if (work) out.push('working (text): ' + (workReps ? '"' + workReps[0] + '"' : work[1] + (work[2] ? '×' + work[2] + (/per side|each leg/i.test(text) ? '/side' : '') : ' sets; reps not stated')));
  else if (/\bworking sets?|work sets?\b/i.test(text)) out.push('working sets mentioned; count not separately stated');
  if (/\btechnique practice\b/i.test(text)) {
    const practice = normalized.match(/\b(\d+)\s+minutes?\b[^.;]*\bbefore the working sets\b/i);
    if (practice) out.push('practice: ' + practice[1] + ' min before working sets (text)');
  }
  const lighterSets = sentences(text).find(s => /\blighter sets\b/i.test(s));
  if (lighterSets) out.push('set detail (text): "' + lighterSets + '"');
  if (!work && !phase) out.push(planRoles ? 'role: see plan text' : 'role: not stated');
  return out.join('; ');
}

function timedPhases(item) {
  const text = clean(item.details);
  const phaseSentence = sentences(text).find(s =>
    (s.match(/\b\d+(?:\.\d+)?\s*(?:minutes?|min)\b/gi)?.length ?? 0) > 1 &&
    /\bwarm[- ]?up|cool[- ]?down|steady|ease down|gradually build/i.test(s));
  return phaseSentence ? 'phases (text): ' + phaseSentence.replace(/^\d+\s+minutes? total[^:]*:\s*/i, '').replace(/\bminutes?\b/gi, 'min') : '';
}

function modeText(items, catalog) {
  const names = { strength: 'Resistance', cardio: 'Cardio', mobility: 'Mobility', mixed: 'Mixed' };
  const modes = [...new Set(items.map(item => names[catalogEntry(item, catalog)?.trainingMode]).filter(Boolean))];
  return modes.length ? modes.join(' + ') + ' (catalog)' : '';
}

function planRoleText(change) {
  return [...new Set(sentences((change.instructions ?? '') + ' ' + (change.structured_payload.expectations ?? ''))
    .filter(s => /\b(?:\d+|one|two|three|four|five)\s+(?:working|work|warm[- ]?up)\s+sets?\b/i.test(s)))].join(' ');
}
function loadText(item) {
  const n = item.exercise?.load_kg;
  const stated=[...String(item.details??'').matchAll(/\b\d+(?:\.\d+)?\s*kg(?:\s+(?:(?:dumbbells?\s+)?in each hand|(?:dumbbells?\s+)?per (?:hand|dumbbell|working arm)|total(?: external(?: load)?)?|in (?:the |each )?working hand))?/gi)].map(m=>m[0]);
  const phrases=[...new Set(stated)];
  if (n == null) return missing+(phrases.length?' (structured); text: '+phrases.join(', '):'');
  if (n === 0) return '0 kg external'+(phrases.length?' / text: '+phrases.join(', '):'');
  const literal=String(n).replace('.', '\\.');
  const basis=String(item.details ?? '').match(new RegExp(`\\b${literal}\\s*kg\\s*(per (?:hand|dumbbell)|in (?:the |each )?working hand|total(?: external load)?)`,'i'))?.[1];
  return `${n} kg${basis ? ' '+basis : ' (recorded; basis unspecified)'}${!basis&&phrases.length?' / text: '+phrases.join(', '):''}`;
}
export function itemSummary(item, { catalog, instructions = '', planRoles = '', sharedUnstatedRole = false } = {}) {
  const e=item.exercise;
  const holdItem = /plank/i.test(item.label) || /\b(?:holds?\s+(?:of|for)\s+\d|\d+\s+(?:short\s+)?holds?|\d+\s*[x×]\s*\d+\s*seconds?)/i.test(item.details ?? '');
  const timedCardio = catalogEntry(item, catalog)?.trainingMode === 'cardio' && e.sets == null && e.reps == null && e.load_kg == null;
  const textTimed = !e && item.minutes != null && /\b(?:walk|ride|march|pedal)\w*\b/i.test(item.label + ' ' + item.details) && !/\b(?:sets?|reps?|repetitions)\b|\d\s*[x×]\s*\d/i.test(item.details ?? '');
  const fields=[`${item.label}: ${item.minutes == null ? missing : item.minutes+' min'}`];
  const holds=[...String(item.details??'').matchAll(/\b(\d+)\s*(?:-| )?second(?:s)?\s*(?:holds?|per (?:hold|set))|\b\d+\s*[x×]\s*(\d+)\s*seconds?\b/gi)].map(m=>m[1]??m[2]);
  const hold=[...new Set(holds)];
  const counted = e?.sets != null && e?.reps != null;
  if (!counted) fields.push(timedCardio ? 'timed cardio; resistance sets/load not applicable' : textTimed ? 'timed activity (text); sets/load not stated' : e?.sets == null ? `sets: ${missing}` : `${e.sets} sets`);
  if(e?.reps != null) fields.push(`${counted ? e.sets+'×' : ''}${e.reps} reps${holdItem?' (recorded)':''}${e.side==='each'?' per side':''}`);
  else if(hold.length===1) fields.push(`${hold[0]} s hold (text)`);
  if (!timedCardio && !textTimed) fields.push(`${e?.load_kg == null ? 'load ' : ''}${loadText(item)}`);
  if(e?.rest_seconds != null)fields.push(`rest ${e.rest_seconds}s`);
  const numericPairs=[...String(item.details??'').matchAll(/\b(\d+)\s*[x×]\s*(\d+)\b/gi)];
  const textualSets=[...String(item.details??'').matchAll(/\b(\d+)\s+sets?\b/gi)];
  const contradiction=e && (numericPairs.some(m=>Number(m[1])!==e.sets || e.reps!=null&&Number(m[2])!==e.reps) || textualSets.some(m=>e.sets!=null&&Number(m[1])!==e.sets));
  // Unlinked blocks can contain an entire circuit or several phases. Preserve
  // every generated activity instead of selecting one prescription sentence.
  if (!e && clean(item.details)) fields.push(`text: "${clean(item.details)}"`);
  else if(contradiction || holdItem || /alternating legs|total per set/i.test(item.details ?? '')) {
    const sentences=String(item.details??'').split(/(?<=[.!?])\s+/);
    const prescription=sentences.find(s=>/\d/.test(s)&&(/\b(?:sets?|reps?|repetitions|holds?)\b|\d\s*[x×]\s*\d/i.test(s)));
    if(prescription)fields.push(`text: "${prescription}"`);
  }
  if (e && e.side == null && !/alternating legs|total per set/i.test(item.details ?? '')) {
    const side = String(item.details ?? '').match(/\b(?:per side|each leg)\b/i)?.[0];
    if (side) fields.push('side (text): ' + side);
  }
  fields.push(equipmentText(item, catalog, instructions));
  const roles = timedCardio || textTimed && !/warm[- ]?up/i.test(item.label + ' ' + item.details) ? '' : roleText(item, planRoles);
  if (roles && !(sharedUnstatedRole && roles === 'role: not stated')) fields.push(roles);
  const phases = e ? timedPhases(item) : '';
  if (phases) fields.push(phases);
  return fields.join('; ');
}

export function outputSummary(result, { catalog } = {}) {
  if(result.error) return `No usable final output. Error: ${result.error}.${result.raw_answer ? ' A task-answer object was returned but did not complete normalization; see Output original.' : ''}`;
  const proposal=result.proposal;
  if(!proposal) return `No plan generated.\n${String(result.reply).split(/(?<=[.!?])\s+/)[0]}`;
  const lines=[];
  for(const change of proposal.changes) {
    const plan=change.structured_payload;
    const planRoles = planRoleText(change);
    const sharedUnstatedRole = !planRoles && plan.items.length > 1 && plan.items.every(item => item.exercise?.sets != null && roleText(item) === 'role: not stated');
    const totals=new Map(), groups=[];
    for(const item of plan.items) {
      const total=totals.get(item.day)??{minutes:0,missing:0};
      if(item.minutes==null)total.missing++;else total.minutes+=item.minutes;totals.set(item.day,total);
      const summary=itemSummary(item, { catalog, instructions: change.instructions, planRoles, sharedUnstatedRole });
      const group=groups.find(g=>g.summary===summary&&!g.days.includes(item.day));
      if(group)group.days.push(item.day);else groups.push({summary,days:[item.day]});
    }
    const mode = modeText(plan.items, catalog);
    lines.push(change.title + (mode ? ' · ' + mode : ''));
    lines.push('Stated: '+plan.time_commitment);
    lines.push('Allocated: '+[...totals].map(([day,t])=>`${shortDate(day)} ${t.minutes}${t.missing?'+ unknown':''} min`).join('; '));
    if (planRoles) lines.push('Plan set roles (text): '+planRoles);
    if (sharedUnstatedRole) lines.push('Set role: not stated for every listed item.');
    for(const group of groups)lines.push(`${group.days.map(shortDate).join('/')} — ${group.summary}`);
  }
  return lines.join('\n');
}

// The conversation reply stays verbatim. The plan is separately rendered in H and
// the full returned task-answer object remains in the machine-readable evidence.
export function originalOutput(result) {
  return result.reply ?? result.raw_answer?.reply ?? `No reply returned. Error: ${result.error??'UNKNOWN'}`;
}

const savedShort = 'Saved v1: Mon squat 3×10 (8 min), knee push-up 3×8 (8 min); Wed reverse lunge 3×8/leg (10 min), front plank 3×20s (5 min). All rests 60s; external loads not provided.';
export function reviewRow(input,result, options = {}) {
  const d=input.persona_demographics,p=input.profile;
  return [
    input.id.slice(-3)+(result.trial?`-R${result.trial}`:''),
    `${d.gender} | ${d.age} years\n${d.weight_kg} kg | ${d.height_cm} cm | BMI ${d.bmi.toFixed(1)}\nGoal: ${p.goal}\nExperience: ${p.experience}\nEquipment: ${p.equipment}`,
    p.considerations,
    `${p.plan_period}\nProfile availability: ${p.available_minutes??missing}${p.available_minutes==null?'':' min'}${input.id==='v3-train-105'?'\nCurrent request: 15 min':''}`,
    input.message,
    input.input_short+(input.saved?'\n'+savedShort:''),
    originalOutput(result),
    outputSummary(result, options),
  ];
}

export function exportRows(runDir,outputFile) {
  const manifest=JSON.parse(fs.readFileSync(path.join(runDir,'manifest-inputs.json'),'utf8'));
  const report=JSON.parse(fs.readFileSync(path.join(runDir,'results.json'),'utf8'));
  if(report.mock||manifest.prepare_only||report.source_drift.length||report.results.length!==270)throw new Error('Expected complete, real, source-stable 270-attempt evidence.');
  const catalog = verifiedCatalog(manifest);
  const inputs=new Map(manifest.inputs.map(s=>[s.id,s]));
  if(new Set(report.results.map(r=>r.attempt_id)).size!==270)throw new Error('Duplicate attempts.');
  const rows={baseline:[],repeats:[]};
  const mappings=[];
  for(const result of report.results) {
    const input=inputs.get(result.id);
    if(!input||result.message!==input.message||result.input_sha256!==input.input_sha256)throw new Error('Input evidence mismatch.');
    const row=reviewRow(input,result,{catalog});
    if(row.some(v=>v.length>32767))throw new Error(`Excel cell limit exceeded: ${result.attempt_id}`);
    rows[result.cohort==='baseline'?'baseline':'repeats'].push(row);
    mappings.push({case_number:row[0],attempt_id:result.attempt_id,input_sha256:input.input_sha256,output_original_sha256:createHash('sha256').update(row[6]).digest('hex'),summary_sha256:createHash('sha256').update(row[7]).digest('hex')});
  }
  if(rows.baseline.length!==240||rows.repeats.length!==30)throw new Error('Wrong cohort counts.');
  fs.mkdirSync(path.dirname(path.resolve(outputFile)),{recursive:true});
  fs.writeFileSync(outputFile,JSON.stringify(rows,null,2)+'\n');
  fs.writeFileSync(outputFile.replace(/\.json$/,'.evidence.json'),JSON.stringify({dataset:manifest.dataset,description:'Output original is the exact unedited Coach conversation reply. Output in short presents actual normalized plan fields, with quoted prescription notes where needed. Full reply plus proposal, including all original instructions, remains in results.json. No clinical judgments. Repeated prescriptions across dates are grouped without merging same-date duplicates.',missing:'Not provided means absent from the structured field; prose may contain additional instructions. Text-only prescriptions are quoted rather than silently converted to structured values.',source_manifest_sha256:createHash('sha256').update(fs.readFileSync(path.join(runDir,'manifest-inputs.json'))).digest('hex'),source_results_sha256:createHash('sha256').update(fs.readFileSync(path.join(runDir,'results.json'))).digest('hex'),mappings},null,2)+'\n');
  return {baseline:rows.baseline.length,repeats:rows.repeats.length,max_summary_chars:Math.max(...[...rows.baseline,...rows.repeats].map(r=>r[7].length))};
}
const entryPath=value=>process.platform==='win32'?path.resolve(value).toLowerCase():path.resolve(value);
if(process.argv[1]&&entryPath(process.argv[1])===entryPath(fileURLToPath(import.meta.url)))console.log(JSON.stringify(exportRows(process.argv[2],process.argv[3])));
