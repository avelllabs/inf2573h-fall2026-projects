import { FunctionsHttpError } from '@supabase/supabase-js';
import type { CoachCurrentDraft, CoachProposal, CoachResult, CoachTurn, EditablePlanChange } from '../../../shared/coach';
import { accountRequest, assertRequestAccount } from './account-request';
export type { CoachProposal, CoachResult, CoachTurn } from '../../../shared/coach';
/** local_date (YYYY-MM-DD) lets the coach date plan items so they land in Meals, Train and Today. */
export type CoachRequest = {request_id:string;message:string;focus_plan_id?:string;locale?:string;local_date?:string;current_draft?:CoachCurrentDraft;session_id?:string};
export type CoachSession = {id:string;user_id:string;title:string;is_legacy:boolean;created_at:string;updated_at:string};
export type CoachHistory = {turns:CoachTurn[];proposals:CoachProposal[];sessions?:CoachSession[];activeSessionId?:string|null};
export class CoachError extends Error {
 constructor(public code:string,message:string){super(message);this.name='CoachError';}
}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,entry])=>JSON.stringify(key)+':'+canonical(entry)).join(',')+'}';
 return JSON.stringify(value);
}
export async function loadCoachHistory(sessionId?:string):Promise<CoachHistory>{
 const account=await accountRequest();const {db,userId,authorization}=account;
 const sessionsResult=await db.from('coach_sessions').select('id,user_id,title,is_legacy,created_at,updated_at').eq('user_id',userId).is('deleted_at',null).order('updated_at',{ascending:false}).limit(100).setHeader('Authorization',authorization);
 await assertRequestAccount(account);
 if(sessionsResult.error)throw new Error('Your conversations could not load. Please try again.');
 const sessions=(sessionsResult.data??[]) as CoachSession[];
 const activeSessionId=sessionId??sessions[0]?.id??null;
 if(!activeSessionId)return {turns:[],proposals:[],sessions,activeSessionId};
 const [turns,proposals]=await Promise.all([
  db.from('coach_turns').select('*').eq('user_id',userId).eq('session_id',activeSessionId).is('deleted_at',null).order('created_at',{ascending:false}).limit(60).setHeader('Authorization',authorization),
  db.from('coach_proposals').select('*').eq('user_id',userId).eq('session_id',activeSessionId).order('created_at',{ascending:false}).limit(60).setHeader('Authorization',authorization),
 ]);
 await assertRequestAccount(account);
 if(turns.error||proposals.error)throw new Error('Your conversation could not load. Please refresh to try again.');
 return {turns:(turns.data??[]).reverse(),proposals:(proposals.data??[]).reverse(),sessions,activeSessionId};
}
export async function deleteCoachSession(id:string):Promise<void>{
 const account=await accountRequest();
 const {data,error}=await account.db.rpc('delete_coach_session',{p_id:id}).setHeader('Authorization',account.authorization);
 await assertRequestAccount(account);
 if(error||data?.id!==id||data.deleted!==true)throw new CoachError('delete_failed','Deletion could not be verified. Try again; your saved plans are unchanged.');
}
export async function sendCoach(request:CoachRequest,signal?:AbortSignal):Promise<CoachResult>{
 const account=await accountRequest();
 const {data,error}=await account.db.functions.invoke('coach',{body:request,timeout:90000,signal,headers:{Authorization:account.authorization}});
 await assertRequestAccount(account);
 if(error){
  if(error instanceof FunctionsHttpError){
   let detail:{error?:{code?:string;message?:string}}|null=null;
   try{detail=await error.context.json();}catch{/* A gateway may return an empty or non-JSON response. */}
   if(detail?.error?.message)throw new CoachError(detail.error.code??'request_failed',detail.error.message);
  }
  throw new CoachError('connection_unknown','The response could not be received. Check the conversation or retry the same message.');
 }
 if(data?.turn?.id!==request.request_id||data.turn.user_id!==account.userId||data.turn.user_message!==request.message||data.turn.status!=='completed'
   ||(request.session_id&&data.turn.session_id!==request.session_id)
   ||(data.proposal&&(data.proposal.user_id!==account.userId||data.proposal.turn_id!==data.turn.id||data.proposal.id!==data.turn.proposal_id))
   ||(data.turn.proposal_id&&!data.proposal))throw new CoachError('connection_unknown','The reply could not be read. Refresh the conversation before trying again.');
 return data as CoachResult;
}
export async function acceptEditedProposal(proposal:CoachProposal,changes:EditablePlanChange[]):Promise<CoachProposal>{
 const account=await accountRequest();
 const {data,error}=await account.db.rpc('accept_edited_coach_proposal',{p_id:proposal.id,p_source_changes:proposal.changes,p_changes:changes}).setHeader('Authorization',account.authorization);
 await assertRequestAccount(account);
 if(error?.code==='40001')throw new CoachError('plan_conflict','This draft or its planning context changed. Ask AI to review your current edits before saving. Your local edits are kept.');
 if(error)throw new CoachError('accept_failed','Your edits could not be confirmed. Keep this card open and retry; nothing is marked saved until the receipt is verified.');
 if(data?.id!==proposal.id||data.user_id!==account.userId||data.status!=='accepted'||!Array.isArray(data.results)||data.results.length!==changes.length
   ||!Array.isArray(data.changes)||data.changes.length!==changes.length||changes.some(edit=>{
    const actual=data.changes.find((row:EditablePlanChange)=>row.plan_id===edit.plan_id);
    return !actual||actual.title!==edit.title||actual.instructions!==edit.instructions||canonical(actual.structured_payload)!==canonical(edit.structured_payload)
      ||!data.results.some((row:{plan_id:string;version:number})=>row.plan_id===edit.plan_id&&Number.isInteger(row.version)&&row.version>0);
   }))throw new CoachError('accept_failed','The save receipt could not be verified. Retry the same edits before making further changes.');
 return data as CoachProposal;
}
export async function acceptProposal(id:string){
 const account=await accountRequest();
 const {data,error}=await account.db.rpc('accept_coach_proposal',{p_id:id}).setHeader('Authorization',account.authorization);
 await assertRequestAccount(account);
 if(error?.code==='40001')throw new CoachError('plan_conflict','A plan changed since this draft was prepared. Ask your coach for an updated draft before confirming.');
 if(error)throw new CoachError('accept_failed','Confirmation could not be verified. Refresh this draft to check its status, then try again if it is still pending.');
 if(!Array.isArray(data)||!data.length||data.some(row=>!row||typeof row.plan_id!=='string'||!Number.isInteger(row.version)||row.version<1))throw new CoachError('accept_failed','Confirmation could not be verified. Refresh this draft to check its status.');
 return data as {plan_id:string;version:number}[];
}
export async function rejectProposal(id:string){
 const account=await accountRequest();
 const {error}=await account.db.rpc('reject_coach_proposal',{p_id:id}).setHeader('Authorization',account.authorization);
 await assertRequestAccount(account);
 if(error)throw new CoachError('reject_failed','Cancellation could not be verified. Refresh this draft to check its status.');
}
