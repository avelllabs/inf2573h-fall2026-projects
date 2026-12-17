// Evaluation-only loader. The original v3 runner and its fixed loader remain frozen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(new URL('../../mobile/package.json', import.meta.url));
const ts = require('typescript');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export async function loadTrainingCandidate() {
  const prefix = path.resolve(os.tmpdir(), 'forme-candidate-');
  const dir = fs.mkdtempSync(prefix);
  const sources = new Map();
  const cleanup = () => {
    if (!path.resolve(dir).startsWith(prefix)) throw new Error('Unexpected candidate temporary path.');
    fs.rmSync(dir, { recursive: true, force: true });
  };
  function compile(file) {
    const relative = path.relative(root, file).replaceAll('\\', '/');
    if (!/^(health-app\/shared\/|health-app\/backend\/supabase\/functions\/coach\/|health-app\/data\/(?:exercises|meals)\/)/.test(relative)) throw new Error('Candidate import escaped the evaluated source modules.');
    if (!/\.(?:ts|json)$/.test(relative)) throw new Error('Unsupported candidate import.');
    const target = path.join(dir, relative.replace(/\.ts$/, '.mjs'));
    if (sources.has(relative)) return target;
    const bytes = fs.readFileSync(file);
    sources.set(relative, { file: relative, sha256: hash(bytes) });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (relative.endsWith('.json')) { fs.writeFileSync(target, bytes); return target; }
    let output = ts.transpileModule(bytes.toString('utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
    const ast = ts.createSourceFile(relative, output, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const replacements = [];
    function inspect(node) {
      let literal;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) literal = node.moduleSpecifier;
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) literal = node.arguments[0];
      if (literal) {
        if (!ts.isStringLiteral(literal)) throw new Error('Dynamic candidate import cannot be source-bound.');
        const specifier = literal.text;
        if (specifier.startsWith('.')) {
          let dependency = path.resolve(path.dirname(file), specifier);
          if (!path.extname(dependency)) dependency += '.ts';
          const compiled = compile(dependency);
          let next = path.relative(path.dirname(target), compiled).replaceAll('\\', '/');
          if (!next.startsWith('.')) next = './' + next;
          replacements.push({ start: literal.getStart(ast) + 1, end: literal.end - 1, value: next });
        } else if (!specifier.startsWith('node:')) throw new Error('Unexpected external candidate dependency.');
      }
      ts.forEachChild(node, inspect);
    }
    inspect(ast);
    for (const replacement of replacements.sort((a, b) => b.start - a.start)) output = output.slice(0, replacement.start) + replacement.value + output.slice(replacement.end);
    fs.writeFileSync(target, output);
    return target;
  }
  try {
    const paths = ['contract', 'scope', 'provider'].map(name => compile(path.join(root, 'health-app/backend/supabase/functions/coach', name + '.ts')));
    paths.push(compile(path.join(root, 'health-app/shared/workout-load.ts')));
    paths.push(compile(path.join(root, 'health-app/shared/meal-catalog.ts')));
    paths.push(compile(path.join(root, 'health-app/shared/workout-feedback-history.ts')));
    const [contract, scope, provider, workoutLoad, meals, workoutFeedbackHistory] = await Promise.all(paths.map(file => import(pathToFileURL(file).href)));
    return { contract, scope, provider, workoutLoad, workoutFeedbackHistory, meals, mealCatalog: meals, sources: [...sources.values()], cleanup };
  } catch (error) { cleanup(); throw error; }
}
