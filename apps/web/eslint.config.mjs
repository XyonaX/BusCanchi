import baseConfig from '@canchi/config/eslint';

export default [
  {
    ignores: ['next-env.d.ts', '.next/**', 'playwright-report/**', 'test-results/**'],
  },
  ...baseConfig,
  {
    files: ['public/sw.js'],
    languageOptions: {
      globals: {
        self: 'readonly',
        caches: 'readonly',
        clients: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        Headers: 'readonly',
      },
    },
  },
];
