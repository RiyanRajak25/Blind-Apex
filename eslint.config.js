import tseslint from 'typescript-eslint'
export default [{files:['**/*.ts'],languageOptions:{parser:tseslint.parser,sourceType:'module'},rules:{'no-debugger':'error','no-unreachable':'error','no-dupe-else-if':'error','no-duplicate-case':'error','no-fallthrough':'error'}}]
