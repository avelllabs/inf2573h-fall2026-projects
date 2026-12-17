import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/coach-history.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { mergeCoachReceipt } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const proposal = (id, status, day) => ({ id, status, created_at: `2026-10-${day}T12:00:00Z`, results: status === 'accepted' ? [{plan_id:'plan',version:1}] : null });
const turn = (id, day) => ({ id, created_at: `2026-10-${day}T12:00:00Z`, status:'completed', assistant_message:'Synthetic reply' });

test('a new draft receipt leaves one actionable pending draft even if all refresh reads fail', () => {
  const original = { turns:[turn('older','09')], proposals:[proposal('saved','accepted','08'),proposal('old-draft','pending','09')] };
  const receipt = { turn:turn('new','10'), proposal:proposal('new-draft','pending','10') };
  const visible = mergeCoachReceipt(original,receipt); // No successful follow-up read is available.
  assert.deepEqual(visible.proposals.filter(item=>item.status==='pending').map(item=>item.id),['new-draft']);
  assert.equal(visible.proposals.find(item=>item.id==='old-draft').status,'rejected');
  assert.deepEqual(visible.proposals[0].results,[{plan_id:'plan',version:1}]);
  assert.equal(original.proposals[1].status,'pending');
  assert.deepEqual(mergeCoachReceipt(visible,receipt),visible);
});
test('replaying a saved response preserves newer draft and chronological conversation order', () => {
  const current = { turns:[turn('old','08'),turn('new','10')], proposals:[proposal('new-draft','pending','10')] };
  const visible = mergeCoachReceipt(current,{turn:turn('old','08'),proposal:proposal('saved','accepted','08')});
  assert.equal(visible.proposals.find(item=>item.id==='new-draft').status,'pending');
  assert.deepEqual(visible.turns.map(item=>item.id),['old','new']);
});
test('a conversational reply without a proposal does not cancel an existing draft', () => {
  const current = { turns:[], proposals:[proposal('draft','pending','09')] };
  assert.deepEqual(mergeCoachReceipt(current,{turn:turn('reply','10'),proposal:null}).proposals,current.proposals);
});
