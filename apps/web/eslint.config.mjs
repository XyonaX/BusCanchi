import baseConfig from '@canchi/config/eslint';

export default [
  {
    ignores: ['next-env.d.ts', '.next/**'],
  },
  ...baseConfig,
];
