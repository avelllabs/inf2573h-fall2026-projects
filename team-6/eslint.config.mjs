import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
  /*
   * Design system guard. App text sizes come from the type scale (text-caption … text-hero in
   * theme.css), and amber comes from the warn tokens, so new code can't drift back to one-off
   * pixel sizes or hex. The marketing site keeps its own display scale.
   */
  {
    files: ['src/components/**/*.tsx', 'src/app/**/*.tsx'],
    ignores: [
      'src/components/site.tsx',
      'src/components/landing.tsx',
      'src/app/opengraph-image.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/text-\\[[0-9.]+px\\]/]',
          message:
            'Use the type scale (text-caption, text-small, text-ui, text-body, text-title, text-section, text-page, text-page-lg, text-display, text-hero).',
        },
        {
          selector: 'TemplateElement[value.raw=/text-\\[[0-9.]+px\\]/]',
          message: 'Use the type scale (text-caption … text-hero).',
        },
        {
          selector: 'Literal[value=/#(c98a00|9a6700|e3b341|fdf3dc|e8c06a)/i]',
          message: 'Use the warn tokens (text-warn, bg-warn-soft, border-warn-line, bg-warn-mark).',
        },
      ],
    },
  },
]);
