import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const module={exports:{}};
const code=ts.transpileModule(fs.readFileSync(new URL('../src/components/RecoverySupport.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
const dependencies={react:{__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}})}},'react-native':{Text:'Text',View:'View'},'./ui':{Button:'Button'},'../theme':{typography:{display:'Georgia'},useAppTheme:()=>({styles:{},colors:{}})}};
vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert(name in dependencies,name);return dependencies[name];}});
const {RecoverySupport}=module.exports;
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];

test('only saved low energy shows recovery choices without changing plans or reminder settings on render',()=>{
 const drafts=[];let reminders=0;
 const props={date:'2026-10-22',hasTraining:true,onAskCoach:draft=>drafts.push(draft),onReminders:()=>reminders++};
 for(const energy of [null,0,-1,1.5,3,4,5,6,NaN,Infinity])assert.equal(RecoverySupport({...props,energy}),null);
 const buttons=flatten(RecoverySupport({...props,energy:2})).filter(node=>node.type==='Button');
 assert.deepEqual(drafts,[]);assert.equal(reminders,0);
 buttons.find(node=>node.props.title==='Ask for a rest day').props.onPress();
 assert.equal(drafts.length,1);assert.match(drafts[0],/2 out of 5/);assert.match(drafts[0],/2026-10-22 only/);assert.match(drafts[0],/Keep every other date and past record unchanged/);assert.match(drafts[0],/review the change before confirming/);
 assert.equal(reminders,0);buttons.find(node=>node.props.title==='Reminder settings').props.onPress();assert.equal(reminders,1);
 const resting=flatten(RecoverySupport({...props,energy:1,hasTraining:false}));
 assert(!resting.some(node=>node.props?.title==='Ask for a rest day'));assert(resting.some(node=>node.props?.title==='Reminder settings'));
});
