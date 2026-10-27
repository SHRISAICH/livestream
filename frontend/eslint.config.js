import tseslint from 'typescript-eslint'
import globals from 'globals'
export default [
  {ignores:['dist/**','node_modules/**']},
  ...tseslint.configs.recommended,
  {files:['src/**/*.{ts,tsx}'],languageOptions:{globals:globals.browser},rules:{'no-empty':'off'}}
]
