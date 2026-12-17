import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const mobileRoot = new URL('../../', import.meta.url);
export const readMobile = file => readFileSync(new URL(file, mobileRoot), 'utf8');
export const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64');
export const catalog = JSON.parse(readMobile('../data/exercises/catalog.json'));
export const exercisesModule = moduleUrl(readMobile('../shared/exercises.ts').replace(/^import rawCatalog.*$/m, `const rawCatalog = ${JSON.stringify(catalog)};`));
export const loadModule = moduleUrl(readMobile('../shared/workout-load.ts').replace(/from '\.\/exercises(?:\.ts)?'/, `from '${exercisesModule}'`));
export const feedbackModule = moduleUrl(readMobile('../shared/workout-feedback.ts'));
export const workoutModule = moduleUrl(readMobile('../shared/workout.ts').replace("from './exercises'", `from '${exercisesModule}'`).replace("from './workout-load'", `from '${loadModule}'`));
export const presentationModule = moduleUrl(readMobile('src/lib/workout-load-presentation.ts').replace("from '../../../shared/workout-load'", `from '${loadModule}'`));
export function mobileModule(file) {
  return moduleUrl(readMobile(file).replace("from '../../../shared/workout'", `from '${workoutModule}'`)
    .replace("from '../../../shared/exercises'", `from '${exercisesModule}'`)
    .replace("from '../../../shared/workout-load'", `from '${loadModule}'`)
    .replace("from '../../../shared/workout-feedback'", `from '${feedbackModule}'`)
    .replace("from './workout-load-presentation'", `from '${presentationModule}'`));
}
