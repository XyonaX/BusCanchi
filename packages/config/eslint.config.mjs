import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export function createBaseConfig() {
  return tseslint.config(
    {
      ignores: ['**/dist/**', '**/.next/**', '**/node_modules/**', '**/coverage/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
      },
    },
  );
}

export default createBaseConfig();
