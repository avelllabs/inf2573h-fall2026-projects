import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
export const mealCatalogData = JSON.parse(fs.readFileSync(new URL('../../../data/meals/catalog.json', import.meta.url), 'utf8'));
export const mealCatalogApi = evaluate('../../../shared/meal-catalog.ts', {
  '../data/meals/catalog.json': mealCatalogData,
  './nutrition.ts': evaluate('../../../shared/nutrition.ts'),
  './recipes.ts': evaluate('../../../shared/recipes.ts'),
});
