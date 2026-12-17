import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(source, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) { assert(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name]; } });
  return module.exports;
}
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ast = ts.createSourceFile('theme.ts', read('../src/theme.ts'), ts.ScriptTarget.Latest, true);
// Preserve the production palette and style expressions; no copied colour fixture.
const declarations = ast.statements.filter(node =>
  ts.isVariableStatement(node) && node.declarationList.declarations.some(d => ['lightColors', 'darkColors', 'typography'].includes(d.name.getText(ast))) ||
  ts.isFunctionDeclaration(node) && node.name?.text === 'createStyles');
const { lightColors, darkColors, createStyles } = evaluate("const { Platform, StyleSheet } = require('react-native');\n" + declarations.map(node => node.getText(ast)).join('\n'), {
  'react-native': { Platform: { OS: 'web', select: value => value.default }, StyleSheet: { create: value => value } },
});
const react = { __esModule: true, default: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) }, useState: initial => [initial, () => {}] };
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const style = value => Object.assign({}, ...(Array.isArray(value) ? value.flat(Infinity).filter(Boolean) : [value]));
function luminance(hex) { const c = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; }
function readable(foreground, background) { const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a); assert((high + .05) / (low + .05) >= 4.5, `${foreground} on ${background} must retain readable text`); }
const { chatTextSizes, chatTextPoints } = evaluate(read('../src/lib/chat-text-size.ts'));

for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
  const theme = { useAppTheme: () => ({ colors, styles: createStyles(colors) }) };
  const base = { react, 'react-native': { Text: 'Text', View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView' }, '../theme': theme, '../lib/i18n': { useI18n: () => ({ t: en => en, language: 'en' }) }, './MotionPressable': { MotionPressable: 'Pressable' } };
  test(`${name}: every selected Chat size retains readable sample and label`, () => {
    for (const size of chatTextSizes) {
      const { ChatTextSizePreferences } = evaluate(read('../src/components/ChatTextSizePreferences.tsx'), { ...base, '../lib/chat-text-size': { chatTextSizes, chatTextPoints }, '../lib/use-chat-text-size': { useChatTextSize: () => ({ size, points: chatTextPoints[size], ready: true, account: 'synthetic', setSize: async () => {} }) }, './ui': { Card: 'Card', Message: 'Message' } });
      const radios = flatten(ChatTextSizePreferences()).filter(node => node.props.accessibilityRole === 'radio');
      assert.equal(radios.length, 4);
      const selected = radios.filter(node => node.props.accessibilityState.checked);
      assert.equal(selected.length, 1);
      const background = style(selected[0].props.style).backgroundColor;
      for (const text of flatten(selected[0]).filter(node => node.type === 'Text')) readable(style(text.props.style).color, background);
    }
  });
  test(`${name}: locked form values and disabled action labels remain reviewable`, () => {
    const { Button, Field } = evaluate(read('../src/components/ui.tsx'), { ...base, './FormMark': { FormMark: 'FormMark' } });
    const button = Button({ title: 'Saving reviewed plan…', disabled: true, onPress() {} });
    assert.equal(button.props.disabled, true);
    assert.equal(button.props.accessibilityState.disabled, true);
    const buttonStyle = style(button.props.style);
    assert.equal(buttonStyle.opacity ?? 1, 1);
    readable(style(flatten(button).find(node => node.type === 'Text').props.style).color, buttonStyle.backgroundColor);
    const input = flatten(Field({ label: 'Reviewed amount', value: '42', disabled: true, onChangeText() {} })).find(node => node.type === 'TextInput');
    assert.equal(input.props.value, '42'); assert.equal(input.props.editable, false); assert.equal(input.props.accessibilityState.disabled, true);
    const inputStyle = style(input.props.style);
    assert.equal(inputStyle.opacity ?? 1, 1); readable(inputStyle.color, inputStyle.backgroundColor);
  });
}
