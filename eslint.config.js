import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig([
  // Not ours to lint: what the tools generate, the design pages (plain HTML),
  // and the agent skill copied from React Router's repository.
  globalIgnores(["build/", ".react-router/", "design/", "mockup/", ".claude/"]),

  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,

  {
    // A file longer than this is doing more than one job. Tests are exempt:
    // a long list of cases is easier to read in one place than split up.
    files: ["app/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts"],
    rules: {
      "max-lines": [
        "error",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
    },
  },

  {
    // The token rules and the database's files are plain modules: they must
    // run, and be tested, without the framework. AGENTS.md, "Rules that must
    // hold", rule 1.
    files: ["app/tokens/**", "app/database/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
                "react-router",
                "react-router/*",
                "@react-router/*",
              ],
              message:
                "app/tokens/ and app/database/ import nothing from the framework.",
            },
            {
              group: ["~/routes/*", "**/routes/*"],
              message:
                "app/tokens/ and app/database/ import nothing from a screen.",
            },
          ],
        },
      ],
    },
  },
]);
