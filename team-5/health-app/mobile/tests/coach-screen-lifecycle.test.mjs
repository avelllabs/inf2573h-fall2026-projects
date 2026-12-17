import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const photoReference = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(fs.readFileSync(new URL('../src/lib/coach-photo-reference.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64'));

const flush = () => new Promise(resolve => setImmediate(resolve));
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const errors = tree => flatten(tree).filter(node => node.type === 'Message' && node.props.error && node.props.text).map(node => node.props.text);
const emptyHistory = () => ({ turns: [], proposals: [] });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** Real CoachScreen with stateful hooks and focus cleanup; storage, child UI and API boundaries are synthetic. */
function harness({ acceptResults = null, sendResult = null, stalledDashboard = false, deleteError = null } = {}) {
  const cells = [], pending = [], historyRequests = [];
  let cursor = 0, dirty = false, focused = true, accepted = 0, resyncs = 0, sent = 0; const deleted=[];
  const sameDeps = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  function effect(callback, deps, focus = false) {
    const index = cursor++, previous = cells[index];
    if (!previous || !sameDeps(previous.deps, deps)) pending.push(() => {
      previous?.cleanup?.();
      cells[index] = { deps, callback, focus, cleanup: !focus || focused ? callback() : undefined };
    });
  }
  const react = { __esModule: true, default: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: 'Fragment' },
    useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial; return [cells[index], next => { const value = typeof next === 'function' ? next(cells[index]) : next; if (!Object.is(value, cells[index])) { cells[index] = value; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; if (!(index in cells)) cells[index] = { current: initial }; return cells[index]; },
    useCallback(callback, deps) { const index = cursor++; if (!cells[index] || !sameDeps(cells[index].deps, deps)) cells[index] = { callback, deps }; return cells[index].callback; },
    useEffect: effect,
  };
  const profile = { onboarding_completed_at: '2026-10-15T12:00:00Z' }, session = { user: { id: 'synthetic-owner' } };
  const unexpected = () => { throw new Error('Unexpected API operation in history lifecycle test'); };
  const dependencies = {
    react,
    'react-native': Object.fromEntries(['ActivityIndicator', 'ScrollView', 'Pressable', 'Text', 'View'].map(name => [name, name])),
    'react-native-svg': { __esModule:true, default:'Svg', Path:'Path' },
    '@react-native-async-storage/async-storage': { getItem: async () => 'seen', setItem: async () => {} },
    'expo-crypto': { randomUUID: () => 'synthetic-request' },
    'expo-router': { router: { navigate: unexpected, push: unexpected }, useFocusEffect: callback => effect(callback, [callback], true) },
    '../../lib/i18n': { useI18n: () => ({ t: en => en, locale: 'en-CA' }) },
    '../../components/ui': { Button: 'Button', Card: 'Card', Message: 'Message', errorText: error => error.message },
    '../../lib/api': { loadDashboard: () => stalledDashboard ? new Promise(()=>{}) : Promise.resolve({ plans: [] }) },
    '../../lib/coach': {
      loadCoachHistory(sessionId) { const request = deferred(); request.sessionId=sessionId;historyRequests.push(request); return request.promise; },
      deleteCoachSession: async id=>{if(deleteError)throw deleteError;deleted.push(id);},
      acceptProposal: async () => { accepted++; if(acceptResults)return acceptResults;throw new Error('Synthetic plan version conflict'); },
      rejectProposal: unexpected, sendCoach: async()=>{sent++;if(sendResult)return sendResult;return unexpected();},
    },
    '../../lib/session': { useSession: () => ({ session }) },
    '../../lib/notifications': { requestReminderResync() { resyncs++; } },
    '../../theme': { typography:{display:'Georgia'}, useAppTheme: () => ({ styles: {}, colors: {} }), useThemeStyles: factory => factory({},48) },
    './ProposalCard': { __esModule: true, default: 'ProposalCard' },
    './CoachPlanEditor': { __esModule: true, default: 'CoachPlanEditor' },
    '../../components/AmbientBackground': { AmbientBackground: 'AmbientBackground' },
    '../../components/CoachAvatar': { CoachAvatar: 'CoachAvatar' },
    '../../components/CoachConversation': { CoachConversationHeader: 'CoachConversationHeader', CoachWelcome: 'CoachWelcome' },
    '../../components/CoachActivity': { CoachActivity: 'CoachActivity' },
    '../../components/CoachMessage': { CoachMessage: 'CoachMessage' },
    '../../components/navigation/PreferencesButton': { PreferencesButton: 'PreferencesButton' },
    '../../lib/profile': { useProfile: () => ({ profile }) },
    '../../lib/coach-history': { mergeCoachReceipt: (history,result)=>({...history,turns:[...history.turns,result.turn],proposals:result.proposal?[...history.proposals,result.proposal]:history.proposals}) },
    '../../lib/coach-photo-reference': photoReference,
    '../../components/CoachComposer': { CoachComposer: 'CoachComposer' },
    '../../components/ChatMediaComposer': { ChatMediaComposer: 'ChatMediaComposer' },
    '../../lib/use-chat-text-size': { useChatTextSize: () => ({ scale: 1 }) },
    '../../lib/body-advice': { requestBodyAdvice: unexpected, putBodyReview: unexpected, getBodyReview: unexpected, clearBodyReview: unexpected },
    '../../../../shared/body': { BODY_MEASUREMENT_KEYS: [] },
    '../../lib/journal-data': { localDate: () => '2026-10-15' },
    '../../lib/chat-activity': { coachRequestActivity: () => 'thinking' },
    '../../components/MotionPressable': { MotionPressable: 'MotionPressable' },
    '../../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
  };
  const module = { exports: {} };
  const source = fs.readFileSync(new URL('../src/features/coach/CoachScreen.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, AbortController, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout: () => 1, clearTimeout() {},
    require: name => { assert.ok(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name]; },
  });
  return {
    historyRequests,
    render() { let tree, count = 0; do { assert(count++ < 10, 'Render loop'); cursor = 0; dirty = false; tree = module.exports.default({ initialDraft: 'Synthetic unsent draft' }); while (pending.length) pending.shift()(); } while (dirty); return tree; },
    blur() { focused = false; for (const cell of cells) if (cell?.focus) { cell.cleanup?.(); cell.cleanup = undefined; } },
    focus() { assert.equal(focused, false); focused = true; for (const cell of cells) if (cell?.focus) cell.cleanup = cell.callback(); },
    unmount() { for (const cell of cells) cell?.cleanup?.(); },
    get accepted() { return accepted; },
    get sent() { return sent; },
    get deleted() { return deleted; },
    get resyncs() { return resyncs; },
  };
}

function composer(tree) {
  const media = flatten(tree).find(node => node.type === 'ChatMediaComposer');
  assert(media); return media.props.children[0](null, null).props;
}
function refresh(tree) {
  const header = flatten(tree).find(node => node.type === 'CoachConversationHeader');
  assert(header); assert.equal(header.props.busy, false); header.props.onRefresh();
}
async function loaded(app, history = emptyHistory()) {
  app.render(); app.historyRequests[0].resolve(history); await flush(); return app.render();
}

test('edited cards remain at the original turn while refreshed server status wins and trimmed anchors never hide them', async () => {
  const original={id:'original',turn_id:'first',status:'pending'};
  const originalTurn={id:'first',user_message:'Create a plan',status:'completed',proposal_id:original.id};
  const app=harness();let tree=await loaded(app,{turns:[originalTurn],proposals:[original]});
  assert.equal(flatten(tree).find(node=>node.type==='AmbientBackground').props.quiet,false);
  flatten(tree).find(node=>node.type==='ProposalCard').props.onModify();
  assert.equal(flatten(app.render()).find(node=>node.type==='AmbientBackground').props.quiet,true);
  const editor=flatten(app.render()).find(node=>node.type==='CoachPlanEditor').props;
  const revised={id:'revised',turn_id:'second',status:'pending'};
  const secondTurn={id:'second',user_message:'Change it',status:'completed',proposal_id:revised.id};
  editor.onReply({turn:secondTurn,proposal:revised});editor.onClose();
  let cards=flatten(app.render()).filter(node=>node.type==='ProposalCard');
  assert.equal(cards.length,1);assert.equal(cards[0].props.proposal.id,revised.id);
  refresh(app.render());app.historyRequests[1].resolve({turns:[originalTurn,secondTurn],proposals:[{...original,status:'rejected'},{...revised,status:'accepted'}]});await flush();
  cards=flatten(app.render()).filter(node=>node.type==='ProposalCard');assert.equal(cards.length,1);assert.equal(cards[0].props.proposal.status,'accepted');
  refresh(app.render());app.historyRequests[2].resolve({turns:[secondTurn],proposals:[{...revised,status:'accepted'}]});await flush();
  cards=flatten(app.render()).filter(node=>node.type==='ProposalCard');assert.equal(cards.length,1);assert.equal(cards[0].props.proposal.id,revised.id);
  app.unmount();
});

test('a failed focus load recovers on refocus, clears its error and unlocks the existing draft', async () => {
  const app = harness(); let tree = app.render(); assert.equal(composer(tree).editable, false);
  app.historyRequests[0].reject(new Error('Synthetic offline history')); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), ['Synthetic offline history']); assert.equal(composer(tree).editable, false);
  app.blur(); app.focus(); tree = app.render(); assert.equal(composer(tree).editable, false);
  app.historyRequests[1].resolve(emptyHistory()); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), []); assert.equal(composer(tree).editable, true); assert.equal(composer(tree).canSend, true);
  assert.equal(composer(tree).value, 'Synthetic unsent draft'); app.unmount();
});

test('a slow dashboard cannot block loaded chat, and a verified reply unlocks immediately without another history read', async () => {
  const result = {turn:{id:'synthetic-request',user_id:'synthetic-owner',user_message:'Synthetic unsent draft',assistant_message:'Your synthetic answer is ready.',status:'completed',proposal_id:null},proposal:null};
  const app=harness({sendResult:result,stalledDashboard:true});
  let tree=await loaded(app);
  assert.equal(composer(tree).editable,true);
  composer(tree).onSend();await flush();tree=app.render();
  assert(flatten(tree).some(node=>node.type==='CoachMessage'&&node.props.text===result.turn.assistant_message));
  assert.equal(composer(tree).editable,true);
  assert.equal(composer(tree).busy,false);
  assert.equal(composer(tree).value,'');
  assert.equal(app.historyRequests.length,1,'verified replies do not need a redundant history fetch');
  app.unmount();
});

test('a focus read started before confirmation cannot restore a pending card over its saved receipt', async () => {
  const app = harness({acceptResults:[{plan_id:'synthetic-plan',version:2}]}), history = {turns:[{id:'synthetic-turn',user_message:'Synthetic plan request',status:'completed',proposal_id:'synthetic-proposal'}],proposals:[{id:'synthetic-proposal',turn_id:'synthetic-turn',status:'pending'}]};
  const tree = await loaded(app,history);
  const confirm = flatten(tree).find(node=>node.type==='ProposalCard').props.onAccept;
  app.blur(); app.focus(); app.render();
  confirm(); await flush();
  assert.equal(app.resyncs,1,'confirmed plans immediately update reminder eligibility');
  assert.equal(app.historyRequests.length,3);
  assert.equal(flatten(app.render()).find(node=>node.type==='ProposalCard').props.proposal.status,'accepted');
  app.historyRequests[1].resolve(history); await flush();
  assert.equal(flatten(app.render()).find(node=>node.type==='ProposalCard').props.proposal.status,'accepted');
  app.historyRequests[2].reject(new Error('Synthetic refresh outage')); await flush();
  const saved = app.render();
  assert.equal(flatten(saved).find(node=>node.type==='ProposalCard').props.proposal.status,'accepted');
  assert.deepEqual(errors(saved),[]);
  assert(flatten(saved).some(node=>node.type==='Message'&&/confirmed version is kept/.test(node.props.text)));
  app.unmount();
});

test('a manual refresh failure is cleared by a later successful focus load', async () => {
  const app = harness(); let tree = await loaded(app);
  refresh(tree); tree = app.render(); assert.equal(composer(tree).editable, false);
  app.historyRequests[1].reject(new Error('Synthetic refresh outage')); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), ['Synthetic refresh outage']); assert.equal(composer(tree).value, 'Synthetic unsent draft');
  app.blur(); app.focus(); app.render(); app.historyRequests[2].resolve(emptyHistory()); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), []); assert.equal(composer(tree).editable, true); app.unmount();
});

test('history responses from a blurred focus cannot replace a newer conversation or restore an obsolete error', async () => {
  for (const failure of [false, true]) {
    const app = harness(); app.render(); app.blur(); app.focus(); app.render();
    const history = { turns: [{ id: 'new', status: 'completed', user_message: 'Newest conversation', assistant_message: null }], proposals: [] };
    app.historyRequests[1].resolve(history); await flush(); app.render();
    if (failure) app.historyRequests[0].reject(new Error('Obsolete network failure'));
    else app.historyRequests[0].resolve({ turns: [{ id: 'old', status: 'completed', user_message: 'Stale conversation', assistant_message: null }], proposals: [] });
    await flush(); const tree = app.render();
    assert.match(textOf(tree), /Newest conversation/); assert.doesNotMatch(textOf(tree), /Stale conversation/);
    assert.deepEqual(errors(tree), []); assert.equal(composer(tree).editable, true); app.unmount();
  }
});

test('focus loading errors recover without erasing an unrelated proposal decision error', async () => {
  const app = harness(), history = { turns: [], proposals: [{ id: 'synthetic-proposal', turn_id: 'synthetic-turn', status: 'pending' }] };
  let tree = await loaded(app, history);
  flatten(tree).find(node => node.type === 'ProposalCard').props.onAccept(); await flush();
  assert.equal(app.accepted, 1); app.historyRequests[1].resolve(history); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), ['Synthetic plan version conflict']);
  app.blur(); app.focus(); app.render(); app.historyRequests[2].reject(new Error('Synthetic focus outage')); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), ['Synthetic focus outage', 'Synthetic plan version conflict']);
  app.blur(); app.focus(); app.render(); app.historyRequests[3].resolve(history); await flush(); tree = app.render();
  assert.deepEqual(errors(tree), ['Synthetic plan version conflict']); assert.equal(composer(tree).editable, true); app.unmount();
});

test('the workout starter prepares an editable draft without sending a request or accepting a plan', async () => {
  for (const [action, expected] of [
    ['onPlan', /plan a workout using my goal and preferences.*Ask about my time and any missing details/],
  ]) {
    const app = harness();
    const tree = await loaded(app);
    const welcome = flatten(tree).find(node => node.type === 'CoachWelcome');
    assert(welcome, 'the shared welcome owns both editable conversation starters');
    assert.equal(welcome.props.disabled, false);
    welcome.props[action]();
    const next = composer(app.render());
    assert.match(next.value, expected);
    assert.equal(next.editable, true);
    assert.equal(next.canSend, true);
    assert.equal(app.accepted, 0);
    assert.equal(app.sent, 0, 'a starter never crosses the send boundary');
    assert.equal(flatten(app.render()).filter(node => node.type === 'ProposalCard').length, 0);
    assert.equal(app.historyRequests.length, 1);
    app.unmount();
  }
});

test('photo starter opens the picker without changing an existing draft or sending',async()=>{
 const app=harness();const tree=await loaded(app);
 flatten(tree).find(node=>node.type==='CoachWelcome').props.onPhoto();
 const next=app.render(),media=flatten(next).find(node=>node.type==='ChatMediaComposer');
 assert.equal(media.props.openPhotoSignal,1);assert.equal(media.props.draft,'Synthetic unsent draft');assert.equal(app.sent,0);
 let photos=0;const editor=media.props.children[0](null,null,{hasPhoto:true,canSend:true,send:()=>photos++}).props;
 assert.equal(editor.sendAccessibilityLabel,'Send photo and question');editor.onSend();assert.equal(photos,1);assert.equal(app.sent,0);app.unmount();
});

test('new and selected conversations fence stale reads and clear only transient drafts',async()=>{
 const app=harness();let tree=await loaded(app,{turns:[],proposals:[],activeSessionId:'earlier',sessions:[{id:'earlier',title:'Earlier conversation'}]});
 flatten(tree).find(node=>node.type==='CoachConversationHeader').props.onNew();tree=app.render();
 assert.equal(composer(tree).value,'');assert.equal(app.historyRequests.length,1);
 flatten(tree).find(node=>node.type==='CoachConversationHeader').props.onHistory('earlier');app.render();
 assert.equal(app.historyRequests[1].sessionId,'earlier');
 app.historyRequests[1].resolve({turns:[],proposals:[],activeSessionId:'earlier',sessions:[]});await flush();
 assert.equal(composer(app.render()).editable,true);app.unmount();
});

test('session deletion is receipt-gated and a failed delete preserves the conversation',async()=>{
 for(const fails of [false,true]){
  const app=harness({deleteError:fails?new Error('Synthetic delete failure'):null});
  let tree=await loaded(app,{turns:[],proposals:[],activeSessionId:'earlier',sessions:[{id:'earlier',title:'Earlier conversation'}]});
  const ok=await flatten(tree).find(node=>node.type==='CoachConversationHeader').props.onDelete('earlier');tree=app.render();
  assert.equal(ok,!fails);assert.equal(flatten(tree).find(node=>node.type==='CoachConversationHeader').props.entries.length,fails?1:0);
  assert.equal(composer(tree).value,fails?'Synthetic unsent draft':'');assert.equal(app.deleted.length,fails?0:1);app.unmount();
 }
});

test('explicit photo handoff preserves an unsent draft and adds unverified text only once without sending', async () => {
  const app=harness();let tree=await loaded(app);
  const image={question:'Can I use this bowl in my lunch plan?',text:'It may contain rice and tofu. The ingredients and portion are uncertain.'};
  flatten(tree).find(node=>node.type==='ChatMediaComposer').props.onImageReply(image);tree=app.render();
  assert.equal(composer(tree).value,'Synthetic unsent draft','receiving a photo answer never changes a draft');
  const usePhoto=()=>flatten(app.render()).find(node=>node.type==='Button'&&node.props.title==='Use photo answer').props.onPress();
  usePhoto();const first=composer(app.render());
  assert.match(first.value,/^Synthetic unsent draft/);assert(first.value.includes(image.question));assert(first.value.includes(image.text));
  assert.match(first.value,/unverified/);assert.match(first.value,/photo is not attached/);assert.equal(first.canSend,true);
  usePhoto();assert.equal(composer(app.render()).value,first.value);assert.equal(app.accepted,0);assert.equal(app.historyRequests.length,1);
  app.unmount();
});

test('long photo handoff adds a bounded labelled excerpt while retaining the full answer', async () => {
  const app=harness();let tree=await loaded(app);
  const text='Synthetic photo description. '.repeat(160)+'Important ending: allergens cannot be verified.';
  flatten(tree).find(node=>node.type==='ChatMediaComposer').props.onImageReply({question:'Can I eat this?',text});
  tree=app.render();flatten(tree).find(node=>node.type==='Button'&&node.props.title==='Use photo answer').props.onPress();tree=app.render();
  const draft=composer(tree);assert.match(draft.value,/^Synthetic unsent draft/);assert(draft.value.length<=4000);
  assert(draft.value.includes('[Excerpt ends here.]'));assert.match(draft.value,/unverified excerpt/);assert.equal(draft.canSend,true);
  assert(flatten(tree).some(node=>node.type==='CoachMessage'&&node.props.text===text),'the full original photo reply is not truncated');
  draft.onChangeText('Help me plan lunch; this photo may show tofu, but ingredients are unverified.');
  assert.equal(composer(app.render()).canSend,true);assert.equal(app.historyRequests.length,1);app.unmount();
});
