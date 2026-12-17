import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import type { CoachProposal, CoachTurn, PlanSnapshot } from '../../../../shared/coach.ts';
import { CoachError, normalizeResponse, parseRequest, weekdayName, withPlanSchedule, buildLoadRecommendationContext, bindCurrentDraft } from './contract.ts';
import { generateScopedReply } from './provider.ts';
import { withAiUsage } from '../_shared/ai-usage.ts';
import { wellnessContext } from './scope.ts';
import { projectCoachLoadHistory, type LoadHistorySession } from '../../../../shared/workout-load.ts';
import { feedbackAwareLoadHistory, projectSavedWorkoutFeedback, projectWorkoutFeedback, recentWorkoutFeedback } from '../../../../shared/workout-feedback-history.ts';
import { healthPrivacy } from '../../../../shared/health-privacy.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
function keyFromMap(name: string, legacy: string) {
  const map = Deno.env.get(name);
  if (map) {
    try { const key = JSON.parse(map).default; if (typeof key === 'string') return key; } catch { /* legacy fallback */ }
  }
  return Deno.env.get(legacy) ?? '';
}
async function readBody(req: Request, signal: AbortSignal) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new CoachError('INVALID_REQUEST', 415, 'Send JSON content.');
  }
  if (Number(req.headers.get('content-length') ?? 0) > 120000) throw new CoachError('REQUEST_TOO_LARGE', 413, 'The draft is too large.');
  const reader = req.body?.getReader();
  if (!reader) throw new CoachError('INVALID_REQUEST', 400, 'Send a message.');
  let size = 0;
  const chunks: Uint8Array[] = [];
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    if (signal.aborted) throw new CoachError('TURN_TIMEOUT', 504, 'That message timed out. Start a new attempt to retry.');
    while (true) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw new CoachError('TURN_TIMEOUT', 504, 'That message timed out. Start a new attempt to retry.');
      if (done) break;
      size += value.byteLength;
      if (size > 120000) { await reader.cancel(); throw new CoachError('REQUEST_TOO_LARGE', 413, 'The draft is too large.'); }
      chunks.push(value);
    }
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new CoachError('INVALID_REQUEST', 400, 'Send a valid JSON message.'); }
}
function databaseError(message: string): CoachError {
  if (message.includes('COACH_SESSION_DELETED')) return new CoachError('CONVERSATION_DELETED', 409, 'This conversation was deleted. Start a new conversation.');
  if (message.includes('COACH_RATE_LIMIT')) return new CoachError('COACH_RATE_LIMIT', 429, 'The coach needs a short break. Try again later; your plans are unchanged.');
  if (message.includes('COACH_CONTEXT_CHANGED')) return new CoachError('COACH_CONTEXT_CHANGED', 409, 'Your personal context or draft changed while the coach was working. Refresh and ask for an updated draft.');
  if (message.includes('COACH_BUSY')) return new CoachError('TURN_IN_PROGRESS', 409, 'The coach is already working on a message. Refresh shortly.');
  if (message.includes('COACH_REQUEST_CONFLICT')) return new CoachError('REQUEST_CONFLICT', 409, 'This request ID belongs to a different message.');
  return new CoachError('DATABASE_UNAVAILABLE', 503, 'Your conversation could not be saved. Please try again.');
}

/** The experience column also carries optional health metadata from older onboarding. */
function trainingExperienceOnly(value:unknown):string|null {
  if(typeof value!=='string')return null;
  const marker='--- Forme onboarding v1 ---';
  const start=value.indexOf(marker);
  if(start<0)return value;
  const base=value.slice(0,start).trim();
  const allowed=value.slice(start).split(/\r?\n/).filter(line=>/^(Recent active days per week|Exercise demo presenter \(visual preference only\)): /.test(line));
  return [base,...allowed].filter(Boolean).join('\n');
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' } }, 405);
  // Stays under the database's 90-second stale-turn reclaim in reserve_coach_turn.
  const startedAt = Date.now();
  const deadline = startedAt + 85000;
  // Generation must leave time to validate and persist its receipt (or failure).
  // Otherwise the same expired fetch signal strands this user's turn as processing.
  const persistenceReserveMs = 8000;
  let stage = 'authenticate';
  const deadlineSignal = AbortSignal.timeout(85000);
  const boundedFetch: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([options.signal, deadlineSignal]) : deadlineSignal });
  let userId: string | undefined;
  let turnId: string | undefined;
  let reserved = false;
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const publicKey = keyFromMap('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const secretKey = keyFromMap('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
  const admin = url && secretKey ? createClient(url, secretKey, { global: { fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } }) : null;
  try {
    if (!url || !publicKey || !admin) throw new CoachError('SERVICE_NOT_CONFIGURED', 503, 'The coach service is being configured.');
    const authorization = req.headers.get('Authorization') ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match) throw new CoachError('SIGN_IN_REQUIRED', 401, 'Sign in to speak with your coach.');
    const client = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization }, fetch: boundedFetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await client.auth.getUser(match[1]);
    if (authError || !auth.user || auth.user.is_anonymous) throw new CoachError('SIGN_IN_REQUIRED', 401, 'Sign in to speak with your coach.');
    userId = auth.user.id;
    const input = parseRequest(await readBody(req, deadlineSignal));
    turnId = input.request_id;
    // Accept the existing dashboard secret name; prefer the conventional uppercase name.
    const apiKey = Deno.env.get('OPENAI_API_KEY') || Deno.env.get('OpenAI_API_KEY');
    if (!apiKey) throw new CoachError('AI_NOT_CONFIGURED', 503, 'The coach is not connected yet. You can still create plans manually.');

    // The service-only reservation enforces owner-scoped idempotency and rate limits in PostgreSQL.
    stage = 'reserve';
    const { data: reservation, error: reservationError } = await admin.rpc('reserve_coach_turn_v3', {
      p_id: turnId, p_user_id: userId, p_message: input.message, p_focus_plan_id: input.focus_plan_id ?? null,
      p_current_draft: input.current_draft ?? null,
      p_session_id: input.session_id ?? null,
    });
    if (reservationError) throw databaseError(reservationError.message);
    if (!reservation?.turn) throw databaseError('');
    const existing = reservation.turn as CoachTurn;
    if (!existing.session_id) throw databaseError('Missing conversation binding');
    if (!reservation.created) {
      if (existing.status === 'completed') {
        const { data: proposal, error } = existing.proposal_id
          ? await client.from('coach_proposals').select('*').eq('id', existing.proposal_id).maybeSingle()
          : { data: null, error: null };
        if (error) throw databaseError('');
        return json({ turn: existing, proposal });
      }
      if (existing.status === 'processing') {
        if (Date.now() - Date.parse(existing.created_at) > 90000) {
          await admin.from('coach_turns').update({ status: 'failed', error_code: 'TURN_TIMEOUT', updated_at: new Date().toISOString() })
            .eq('id', turnId).eq('user_id', userId).eq('status', 'processing');
          throw new CoachError('TURN_TIMEOUT', 504, 'That message timed out. Start a new attempt to retry.');
        }
        throw new CoachError('TURN_IN_PROGRESS', 409, 'The coach is still working. Refresh shortly.');
      }
      throw new CoachError(existing.error_code ?? 'TURN_FAILED', 409, 'That attempt did not finish. Retry as a new attempt.');
    }
    reserved = true;
    stage = 'context';
    const [recent, plansResult, pending, profileResult, nutritionResult, workoutHistoryResult, feedbackResult] = await Promise.all([
      client.from('coach_turns').select('*').eq('session_id', existing.session_id).eq('status', 'completed').order('created_at', { ascending: false }).limit(30),
      client.from('plans').select('*').order('updated_at', { ascending: false }).limit(8),
      client.from('coach_proposals').select('*').eq('session_id', existing.session_id).eq('status', 'pending').order('created_at', { ascending: false }).limit(1),
      client.from('wellness_profiles').select('goal,experience,available_minutes,equipment,diet_preferences,cuisine_preferences,meals_per_day,allergies,considerations,plan_period,assistant_name,sleep_target_hours,usual_bedtime,usual_wake_time').eq('user_id', userId).maybeSingle(),
      client.from('nutrition_targets').select('kcal,protein_g,carbs_g,fat_g,source,rationale,version,updated_at').eq('user_id', userId).maybeSingle(),
      client.from('workout_sessions').select('id,user_id,started_at,finished_at,exercises').eq('user_id', userId)
        .gte('finished_at', new Date(Date.now() - 90 * 86400000).toISOString()).order('finished_at', { ascending: false }).limit(20),
      client.from('workout_feedback').select('event_id,user_id,session_id,exercise_row_id,set_id,exercise_id,catalog_version,feedback,created_at').eq('user_id', userId)
        .gte('created_at', new Date(Date.now() - 90 * 86400000).toISOString()).order('created_at', { ascending: false }).order('event_id', { ascending: false }).limit(100),
    ]);
    if (recent.error || plansResult.error || pending.error || profileResult.error || nutritionResult.error || workoutHistoryResult.error || feedbackResult.error) throw databaseError('');
    let currentDraft = pending.data?.[0] ?? null;
    if(input.current_draft){
      const source=await client.from('coach_proposals').select('*').eq('id',input.current_draft.proposal_id).eq('session_id',existing.session_id).maybeSingle();
      if(source.error||!source.data)throw new CoachError('DRAFT_UNAVAILABLE',409,'This draft is unavailable. Your local edits are kept.');
      currentDraft={...source.data,changes:bindCurrentDraft(input.current_draft,source.data as CoachProposal),status:'pending'};
    }
    const shareHealth=healthPrivacy(profileResult.data).healthAI;
    const workoutSessions = (workoutHistoryResult.data ?? []) as LoadHistorySession[];
    const recentFeedback = recentWorkoutFeedback((feedbackResult.data ?? []).map(row => ({ eventId: row.event_id, userId: row.user_id,
      sessionId: row.session_id, exerciseRowId: row.exercise_row_id, setId: row.set_id, exerciseId: row.exercise_id,
      catalogVersion: row.catalog_version, feedback: row.feedback, createdAt: row.created_at })), userId, Date.now());
    const completedWorkingLoads = shareHealth ? feedbackAwareLoadHistory(workoutSessions, recentFeedback, { userId, now: Date.now() }) : [];
    let plans = (plansResult.data ?? []) as PlanSnapshot[];
    if (input.focus_plan_id) {
      const focus = await client.from('plans').select('*').eq('id', input.focus_plan_id).maybeSingle();
      if (focus.error) throw databaseError('');
      if (!focus.data) throw new CoachError('PLAN_NOT_FOUND', 404, 'This plan is no longer available. Refresh your plans.');
      plans = [focus.data as PlanSnapshot, ...plans.filter(p => p.id !== input.focus_plan_id)];
    }
    // Budget complete text and structured schedules together, retaining the focused/first plan intact.
    let planChars = 0;
    plans = plans.filter((plan, index) => {
      planChars += plan.instructions.length + JSON.stringify(plan.structured_payload ?? null).length;
      return index === 0 || planChars <= 30000;
    });
    // Older clients scheduled items separately from the plan payload. Use the
    // same effective dates as Meals/Train and the confirmation comparison.
    plans = await Promise.all(plans.map(async plan => {
      const schedule=await client.from('plan_item_schedule').select('plan_id,plan_version,item_index,local_date')
        .eq('user_id',userId).eq('plan_id',plan.id).eq('plan_version',plan.version).order('item_index').limit(30);
      if(schedule.error)throw databaseError('');
      return withPlanSchedule(plan,schedule.data??[]);
    }));
    // The app sends the user's local calendar date; older builds fall back to the UTC date.
    const today = input.local_date ?? new Date().toISOString().slice(0, 10);
    const context = {
      capabilities: { reminder_settings: true },
      today: { local_date: today, weekday: weekdayName(today) },
      wellness_profile: wellnessContext(shareHealth && profileResult.data ? {...profileResult.data,considerations:profileResult.data.considerations?.split(/\r?\n/).filter((line:string)=>! /^(Optional health storage|Optional health AI context|Terms version): /.test(line)).join('\n')} : profileResult.data ? {
        goal:profileResult.data.goal,experience:trainingExperienceOnly(profileResult.data.experience),available_minutes:profileResult.data.available_minutes,
        equipment:profileResult.data.equipment,plan_period:profileResult.data.plan_period,assistant_name:profileResult.data.assistant_name,
      } : null),
      completed_working_loads: completedWorkingLoads,
      recent_workout_feedback: shareHealth ? projectWorkoutFeedback(recentFeedback, workoutSessions, userId) : [],
      workout_feedback_from_saved_sessions: shareHealth ? projectSavedWorkoutFeedback(workoutSessions, userId, Date.now()) : [],
      confirmed_nutrition_target: shareHealth ? nutritionResult.data ?? null : null,
      focus_plan_id: input.focus_plan_id ?? null,
      saved_plans: plans.map(({ id, title, kind, instructions, version, structured_payload }) => ({ id, title, kind, instructions, version, structured_payload })),
      pending_draft: currentDraft ? {
        summary: currentDraft.summary, status: 'pending',
        changes: currentDraft.changes.map((c: Record<string, unknown>) => ({
          plan_id: c.expected_version === 0 ? null : c.plan_id, expected_version: c.expected_version,
          title: c.title, kind: c.kind, instructions: c.instructions, structured_payload: c.structured_payload,
        })),
      } : null,
    };
    const history: { role: 'user' | 'assistant'; content: string; createdAt: string }[] = [];
    let historyChars = 0;
    for (const turn of (recent.data ?? []) as CoachTurn[]) {
      const size = turn.user_message.length + (turn.assistant_message?.length ?? 0);
      if (historyChars + size > 20000) break;
      historyChars += size;
      history.unshift({ role: 'user', content: turn.user_message, createdAt: turn.created_at }, { role: 'assistant', content: turn.assistant_message ?? '', createdAt: turn.created_at });
    }
    const withoutLoads = JSON.stringify({ context: { ...context, completed_working_loads: [] }, history, message: input.message }).length;
    context.completed_working_loads = projectCoachLoadHistory(completedWorkingLoads, Math.max(0, 100000 - withoutLoads - 64));
    if (JSON.stringify({ context, history, message: input.message }).length > 100000) throw new CoachError('CONTEXT_TOO_LARGE', 422, 'This plan is too large to adjust in one conversation. Edit it manually or split it into smaller plans.');
    // Recheck immediately before external inference: context assembly can outlive a consent change.
    // This cannot retract an already-dispatched provider request; the revision guard also rejects its completion.
    const ensureHealthConsent = async () => { if (shareHealth) {
      stage = 'consent';
      const latest = await client.from('wellness_profiles').select('considerations').eq('user_id', userId).maybeSingle();
      if (latest.error) throw databaseError('');
      if (!healthPrivacy(latest.data).healthAI) throw new CoachError('COACH_CONTEXT_CHANGED', 409, 'Your privacy preferences changed. Start a new request to use your current preferences. Your local edits are kept.');
    } };
    const ensureConversationActive = async () => {
      const [current, activeTurn] = await Promise.all([
        client.from('coach_sessions').select('id').eq('id', existing.session_id).eq('user_id', userId).maybeSingle(),
        client.from('coach_turns').select('id,status,session_id').eq('id', turnId).eq('user_id', userId).eq('session_id', existing.session_id).eq('status', 'processing').maybeSingle(),
      ]);
      if (current.error || activeTurn.error) throw databaseError('');
      if (current.data?.id !== existing.session_id || activeTurn.data?.id !== turnId || activeTurn.data?.status !== 'processing' || activeTurn.data?.session_id !== existing.session_id) throw new CoachError('CONVERSATION_DELETED', 409, 'This conversation is no longer active. Start a new conversation.');
    };
    await ensureConversationActive();
    await ensureHealthConsent();
    const remaining = deadline - Date.now() - persistenceReserveMs;
    if (remaining <= 0) throw new CoachError('TURN_TIMEOUT', 504, 'That message timed out. Start a new attempt to retry.');
    stage = 'generate';
    // The provider can make a scope call, an answer call and a tool continuation.
    // Check each outbound boundary, not merely the start of that multi-call pipeline.
    const modelOutput = await withAiUsage({ userId, requestId: turnId, feature: 'coach', serverUrl: url, serviceKey: secretKey, priceCatalog: Deno.env.get('AI_USAGE_PRICE_CATALOG'), beforeSend: async () => { await ensureConversationActive(); await ensureHealthConsent(); stage = 'generate'; } }, boundedFetch,
      tracked => generateScopedReply(apiKey, input.message, context, history, tracked, remaining));
    stage = 'validate';
    const loadContext=buildLoadRecommendationContext(context, input.message, history);
    // Explicitly edited plan targets are user context, never evidence of completed training.
    if(input.current_draft)loadContext.userText+='\n'+input.current_draft.changes.flatMap(change=>change.structured_payload.items.flatMap(item=>{
      const load=item.exercise?.load;
      return load?.source==='user'&&item.exercise?.load_kg!=null?[`For ${item.label}, I set ${load.equipmentId.replace(/_/g,' ')} ${load.basis==='machine_stack'?'machine display ':''}load to ${item.exercise.load_kg} kg.`]:[];
    })).join('\n');
    const normalized = normalizeResponse(modelOutput, plans, () => crypto.randomUUID(), today, loadContext);
    const proposal = normalized.proposal ? { id: crypto.randomUUID(), ...normalized.proposal } : null;
    stage = 'complete';
    const { data: result, error: completionError } = await admin.rpc('complete_coach_turn', {
      p_id: turnId, p_user_id: userId, p_reply: normalized.reply, p_proposal: proposal, p_source_proposal_id: pending.data?.[0]?.id ?? null,
    });
    if (completionError || !result?.turn) throw databaseError(completionError?.message ?? '');
    console.info('coach_request_completed', { elapsed_ms: Date.now() - startedAt });
    return json(result);
  } catch (error) {
    const safe = error instanceof CoachError ? error : new CoachError('COACH_UNAVAILABLE', 503, 'The coach is unavailable. Your saved plans are unchanged.');
    if (admin && reserved && turnId && userId) {
      try {
        await admin.from('coach_turns').update({ status: 'failed', error_code: safe.code, updated_at: new Date().toISOString() })
          .eq('id', turnId).eq('user_id', userId).eq('status', 'processing');
      } catch { /* Keep the safe response if the deadline expired; database stale-turn reclaim still applies. */ }
    }
    // Only diagnostic codes are logged, never conversations or credentials.
    console.warn('coach_request_failed', { code: safe.code, stage, elapsed_ms: Date.now() - startedAt });
    return json({ error: { code: safe.code, message: safe.message } }, safe.status);
  }
});
