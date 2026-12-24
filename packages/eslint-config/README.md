# ESLint Config for Hono projects

## Installation

```bash
npm install @hono/eslint-config
# or
pnpm add @hono/eslint-config
```

## Setting

`eslint.config.mjs`

```js
import baseConfig from '@hono/eslint-config'

export default [
  { ignores: ['eslint.config.mjs'] },
  ...baseConfig,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
]
```

This config enables typescript-eslint's type-checked rule sets
(`strictTypeChecked` and `stylisticTypeChecked`), so typed linting must be
configured as above. Without `languageOptions.parserOptions`, ESLint fails
while loading rules that require type information, for example:

```
Error while loading rule '@typescript-eslint/await-thenable': You have used
a rule which requires type information, but don't have parserOptions set to
generate type information for this file.
```

## Authors

- Yusuke Wada <https://github.com/yusukebe>

## License

MIT
