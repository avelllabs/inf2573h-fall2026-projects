// Transpiles the real coach Edge Function modules (and the shared code they import) so Node can run them unchanged.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const coachDir = new URL('../../../backend/supabase/functions/coach/', import.meta.url);
const sharedDir = new URL('../../../shared/', import.meta.url);
const sources = { contract: coachDir, scope: coachDir, provider: coachDir, 'exercise-tools': coachDir, exercises: sharedDir, recipes: sharedDir, nutrition: sharedDir, 'meal-catalog': sharedDir, 'workout-load': sharedDir };

export async function loadCoach() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'form-coach-eval-'));
  for (const [name, base] of Object.entries(sources)) {
    const source = fs.readFileSync(new URL(name + '.ts', base), 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
    fs.writeFileSync(path.join(dir, name + '.mjs'), output.replaceAll('./contract.ts', './contract.mjs').replaceAll('./scope.ts', './scope.mjs')
      .replaceAll('./exercise-tools.ts', './exercise-tools.mjs').replaceAll('../../../../shared/exercises.ts', './exercises.mjs')
      .replaceAll('../../../../shared/recipes.ts', './recipes.mjs').replaceAll('../../../../shared/nutrition.ts', './nutrition.mjs')
      .replaceAll('../../../../shared/workout-load.ts', './workout-load.mjs').replaceAll('./exercises.ts', './exercises.mjs').replaceAll("'./exercises'", "'./exercises.mjs'")
      .replaceAll('../../../../shared/meal-catalog.ts', './meal-catalog.mjs').replaceAll('./recipes.ts', './recipes.mjs').replaceAll('./nutrition.ts', './nutrition.mjs')
      .replaceAll('../data/exercises/catalog.json', './catalog.json').replaceAll('../data/meals/catalog.json', './meal-catalog.json'));
  }
  fs.copyFileSync(new URL('../data/exercises/catalog.json', sharedDir), path.join(dir, 'catalog.json'));
  fs.copyFileSync(new URL('../data/meals/catalog.json', sharedDir), path.join(dir, 'meal-catalog.json'));
  const load = name => import(pathToFileURL(path.join(dir, name + '.mjs')).href);
  const [contract, scope, provider, meals, workoutLoad] = [await load('contract'), await load('scope'), await load('provider'), await load('meal-catalog'), await load('workout-load')];
  return { contract, scope, provider, meals, workoutLoad, cleanup: () => {
    if (!path.resolve(dir).startsWith(path.resolve(os.tmpdir(), 'form-coach-eval-'))) throw new Error('Unexpected coach temporary path.');
    fs.rmSync(dir, { recursive: true, force: true });
  } };
}
