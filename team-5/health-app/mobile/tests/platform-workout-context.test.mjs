import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function evaluate(relative, dependencies) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}

const session = { useSession: () => ({ session: { user: { id: 'synthetic-platform-user' } } }) };
const workout = evaluate('../src/lib/workout-context.tsx', {
  react: React,
  'react-native': { AppState: {} },
  '@react-native-async-storage/async-storage': {},
  './private-device-storage': {},
  './sensitive-storage': {},
  'expo-crypto': {},
  './session': session,
  './workout-engine': { advanceWorkout: value => value },
  './workouts-api': {},
  '../../../shared/workout-feedback': {},
  './product-analytics': {},
  './profile': { useProfile: () => ({ profile: null }) },
  './onboarding-profile': {},
  './workout-defaults': {},
  '../../../shared/health-privacy': evaluate('../../shared/health-privacy.ts', {}),
  '../components/ui': { errorText: value => String(value) },
});

function WorkoutConsumer() {
  const context = workout.useWorkout();
  assert.equal(context.draft, null);
  assert.equal(typeof context.begin, 'function');
  assert.equal(typeof context.save, 'function');
  return React.createElement('span', null, 'workout context available');
}
function Stack({ children }) {
  return React.createElement(React.Fragment, null, children, React.createElement(WorkoutConsumer));
}
Stack.Screen = function Screen() { return null; };

for (const file of ['MainLayout.tsx', 'MainLayout.ios.tsx']) {
  test(`${file} supplies real workout context to authenticated stack screens`, () => {
    const { default: Layout } = evaluate(`../src/components/navigation/${file}`, {
      react: React,
      'expo-router': { Stack },
      '../../lib/workout-context': workout,
      '../../lib/session': session,
      '../../lib/i18n': { useI18n: () => ({ t: value => value }) },
      '../../theme': { useAppTheme: () => ({ colors: { paper: '#ffffff' } }) },
      // The reminder sync renders nothing; its own behaviour is covered elsewhere.
      '../ReminderSync': { ReminderSync: () => null },
    });
    assert.equal(renderToStaticMarkup(React.createElement(Layout)), '<span>workout context available</span>');
  });
}
