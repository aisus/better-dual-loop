// ESLint's, typescript-eslint's and Vue's recommended rules; Prettier does the formatting (npm run
// lint checks both, vue-tsc the types: npm run typecheck). JavaScript, the one file that is: ESLint
// loads a TypeScript config only with an unstable flag or one more package.
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import vue from "eslint-plugin-vue";
import globals from "globals";
import ts from "typescript-eslint";

export default [
  { ignores: ["build/", "firmware/"] },
  js.configs.recommended,
  ...ts.configs.recommended.map((config) => ({ ...config, files: ["**/*.ts", "**/*.vue"] })),
  ...vue.configs["flat/recommended"],
  { files: ["**/*.vue"], languageOptions: { parserOptions: { parser: ts.parser } } },
  prettier,
  {
    rules: {
      curly: ["error", "multi-line"], // braces when the body is on its own line
      "no-sequences": "error", // no comma expressions
      "one-var": ["error", "never"], // one declaration per statement
    },
  },
  { files: ["web/**", "lib/**", "mod/hooks.ts"], languageOptions: { globals: globals.browser } },
  {
    files: ["vite.config.ts", "eslint.config.js", "tests/**", "tools/**"],
    languageOptions: { globals: globals.node },
  },
  // the browser tests also run code in the page
  { files: ["tests/page/**"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
