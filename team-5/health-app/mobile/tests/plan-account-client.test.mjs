import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function compile(name, dependencies) {
  const code=ts.transpileModule(readFileSync(new URL(`../src/lib/${name}.ts`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};new Function('exports','require',code)(exports,name=>{assert(name in dependencies,`Unexpected dependency: ${name}`);return dependencies[name];});return exports;
}
class HttpError extends Error {constructor(body){super('Synthetic failure');this.context={json:async()=>body};}}
function harness({result={data:null,error:null},onRequest=()=>{},sessionError=null,user='owner-a',anonymous=false}={}) {
  const calls=[];let currentUser=user;
  const session=()=>currentUser?{user:{id:currentUser,is_anonymous:anonymous},access_token:`token-${currentUser}`}:null;
  const request=(kind,name,args)=>{
    const call={kind,name,args,filters:[],headers:{}};calls.push(call);
    const query={select(){return query;},eq(...filter){call.filters.push(filter);return query;},is(...filter){call.filters.push(filter);return query;},order(){return query;},limit(){return query;},range(...range){call.range=range;return query;},maybeSingle(){return query;},setHeader(key,value){call.headers[key]=value;return query;},then(resolve,reject){onRequest(call,changeUser);return Promise.resolve(typeof result==='function'?result(call):result).then(resolve,reject);}};
    return query;
  };
  const changeUser=value=>{currentUser=value;};
  const db={auth:{getSession:async()=>({data:{session:session()},error:sessionError})},from:name=>request('read',name),rpc:(name,args)=>request('rpc',name,args),functions:{invoke:async(name,args)=>{const call={kind:'invoke',name,...args};calls.push(call);onRequest(call,changeUser);return typeof result==='function'?result(call):result;}}};
  const account=compile('account-request',{'./supabase':{supabase:db}});
  return {calls,changeUser,account,api:compile('api',{'./account-request':account}),coach:compile('coach',{'./account-request':account,'@supabase/supabase-js':{FunctionsHttpError:HttpError}})};
}
const request={request_id:'turn-a',message:'Prepare a gentle week.',local_date:'2026-10-21'};
const turn={id:'turn-a',user_id:'owner-a',user_message:request.message,status:'completed',assistant_message:'Review your plan.',proposal_id:null};
const plan={id:'plan-a',kind:'meal',title:' My week ',instructions:' original notes ',version:3,structured_payload:{schema_version:1,items:[{day:'2026-10-21',label:'Lunch',details:'Food',minutes:null}],period:'One day',time_commitment:'10 min',expectations:'A planned lunch'}};

test('signed-out, anonymous and unreadable sessions cannot send coach messages or plan writes',async()=>{
  for(const options of [{user:null},{anonymous:true},{sessionError:new Error('session unavailable')}]){
    const app=harness(options);await assert.rejects(app.coach.sendCoach(request),{code:'SIGN_IN_REQUIRED'});await assert.rejects(app.api.savePlan(plan),{code:'SIGN_IN_REQUIRED'});assert.deepEqual(app.calls,[]);
  }
});
test('coach sends the original account token, validates the turn identity and bounds client waiting',async()=>{
  const app=harness({result:{data:{turn,proposal:null},error:null}});
  assert.deepEqual(await app.coach.sendCoach(request),{turn,proposal:null});
  assert.equal(app.calls.length,1);assert.deepEqual(app.calls[0].body,request);assert.equal(app.calls[0].headers.Authorization,'Bearer token-owner-a');assert.equal(app.calls[0].timeout,90000);
});
test('coach rejects cross-account, wrong-request and incomplete receipts without retrying',async()=>{
  for(const changed of [{...turn,id:'different-turn'},{...turn,user_id:'owner-b'},{...turn,status:'processing'},{...turn,user_message:'different message'},{...turn,proposal_id:'missing-proposal'}]){
    const app=harness({result:{data:{turn:changed,proposal:null},error:null}});await assert.rejects(app.coach.sendCoach(request),{code:'connection_unknown'});assert.equal(app.calls.length,1);
  }
  const app=harness({result:{data:{turn,proposal:null},error:null},onRequest:(_,change)=>change('owner-b')});await assert.rejects(app.coach.sendCoach(request),{code:'ACCOUNT_CHANGED'});assert.equal(app.calls[0].headers.Authorization,'Bearer token-owner-a');
});
test('coach history uses owner filters and one pinned token, discarding a response after account change',async()=>{
  const session={id:'conversation-a',user_id:'owner-a',title:'A gentle week'};
  for(const change of [false,true]){
    const app=harness({result:call=>({data:call.name==='coach_sessions'?[session]:[],error:null}),onRequest:(_,setUser)=>{if(change)setUser('owner-b');}});
    if(change)await assert.rejects(app.coach.loadCoachHistory(),{code:'ACCOUNT_CHANGED'});else assert.deepEqual(await app.coach.loadCoachHistory(),{turns:[],proposals:[],sessions:[session],activeSessionId:session.id});
    assert.equal(app.calls.length,change?1:3);for(const call of app.calls){assert(call.filters.some(([key,value])=>key==='user_id'&&value==='owner-a'));assert.equal(call.headers.Authorization,'Bearer token-owner-a');if(call.name!=='coach_sessions')assert(call.filters.some(([key,value])=>key==='session_id'&&value===session.id));if(call.name!=='coach_proposals')assert(call.filters.some(([key,value])=>key==='deleted_at'&&value===null));}
  }
  const late=harness({result:call=>({data:call.name==='coach_sessions'?[session]:[],error:null}),onRequest:(call,setUser)=>{if(call.name==='coach_turns')setUser('owner-b');}});
  await assert.rejects(late.coach.loadCoachHistory(),{code:'ACCOUNT_CHANGED'});assert.equal(late.calls.length,3);assert(late.calls.every(call=>call.headers.Authorization==='Bearer token-owner-a'));
});

test('conversation deletion requires the exact receipt and cannot acknowledge a newly selected account',async()=>{
  const id='conversation-a';
  for(const data of [null,{id,deleted:false},{id:'other',deleted:true}])await assert.rejects(harness({result:{data,error:null}}).coach.deleteCoachSession(id),{code:'delete_failed'});
  const valid=harness({result:{data:{id,deleted:true},error:null}});await valid.coach.deleteCoachSession(id);assert.equal(valid.calls[0].name,'delete_coach_session');assert.deepEqual(valid.calls[0].args,{p_id:id});assert.equal(valid.calls[0].headers.Authorization,'Bearer token-owner-a');
  const late=harness({result:{data:{id,deleted:true},error:null},onRequest:(_,change)=>change('owner-b')});await assert.rejects(late.coach.deleteCoachSession(id),{code:'ACCOUNT_CHANGED'});
});
test('confirmation validates nonempty version receipts and retains useful stale-plan conflicts',async()=>{
  for(const data of [null,[],[{plan_id:'plan-a',version:0}],[{plan_id:'plan-a',version:1.5}]])await assert.rejects(harness({result:{data,error:null}}).coach.acceptProposal('proposal-a'),{code:'accept_failed'});
  const app=harness({result:{data:[{plan_id:'plan-a',version:4}],error:null}});assert.deepEqual(await app.coach.acceptProposal('proposal-a'),[{plan_id:'plan-a',version:4}]);assert.equal(app.calls[0].headers.Authorization,'Bearer token-owner-a');
  await assert.rejects(harness({result:{data:null,error:{code:'40001'}}}).coach.acceptProposal('proposal-a'),{code:'plan_conflict'});
});
test('confirmation and cancellation cannot acknowledge decisions in a newly selected account',async()=>{
  for(const method of ['acceptProposal','rejectProposal']){
    const app=harness({result:{data:[{plan_id:'plan-a',version:4}],error:null},onRequest:(_,change)=>change('owner-b')});await assert.rejects(app.coach[method]('proposal-a'),{code:'ACCOUNT_CHANGED'});assert.equal(app.calls.length,1);assert.equal(app.calls[0].headers.Authorization,'Bearer token-owner-a');
  }
});
test('manual structured edits preserve all reviewed content and exact expected version',async()=>{
  for(const kind of ['meal','workout']){
    const app=harness();await app.api.savePlan({...plan,kind});const call=app.calls[0];assert.equal(call.name,kind==='meal'?'save_meal_plan':'save_workout_plan');assert.deepEqual(call.args,{p_id:'plan-a',p_title:'My week',p_instructions:'original notes',p_expected_version:3,p_structure:plan.structured_payload});assert.equal(call.headers.Authorization,'Bearer token-owner-a');
  }
});
test('plan, schedule and recording writes are pinned and cannot report success after account changes',async()=>{
  const writes=[api=>api.savePlan(plan),api=>api.savePlan({...plan,structured_payload:null}),api=>api.saveSchedule(plan,['2026-10-21']),api=>api.removePlan(plan),api=>api.logActivity({id:'activity-a',name:'Walk',minutes:10}),api=>api.logMeal({id:'meal-a',name:'Rice',kcal:220,protein_g:4,carbs_g:45,fat_g:1}),api=>api.checkIn(4)];
  for(const write of writes){const app=harness({onRequest:(_,change)=>change('owner-b')});await assert.rejects(write(app.api),{code:'ACCOUNT_CHANGED'});assert.equal(app.calls.length,1);assert.equal(app.calls[0].headers.Authorization,'Bearer token-owner-a');}
});
test('dashboard, exact-plan and version history reads carry owner filters and reject late account responses',async()=>{
  for(const read of [api=>api.loadDashboard(),api=>api.loadPlan('plan-a'),api=>api.history('plan-a')]){
    const app=harness({result:{data:[],error:null},onRequest:(_,change)=>change('owner-b')});await assert.rejects(read(app.api),{code:'ACCOUNT_CHANGED'});
    for(const call of app.calls){assert.equal(call.headers.Authorization,'Bearer token-owner-a');if(call.kind==='read')assert(call.filters.some(([key,value])=>key==='user_id'&&value==='owner-a'));}
  }
});
test('schedule pagination stops immediately when an account switches between pages',async()=>{
  const app=harness({result:{data:Array.from({length:500},(_,i)=>({item_index:i})),error:null},onRequest:(_,change)=>change('owner-b')});await assert.rejects(app.api.loadSchedules(),{code:'ACCOUNT_CHANGED'});assert.equal(app.calls.length,1);assert.deepEqual(app.calls[0].range,[0,499]);
});
