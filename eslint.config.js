import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const FRAMEWORK = {
  group: [
    "react",
    "react/*",
    "react-dom",
    "react-dom/*",
    "react-router",
    "react-router/*",
    "@react-router/*",
  ],
  message: "app/tokens/ and app/database/ import nothing from the framework.",
};

const ABOVE = {
  group: [
    "~/routes/*",
    "**/routes/*",
    "~/server/*",
    "**/server/*",
    "~/ui/*",
    "**/ui/*",
    "~/components/*",
    "**/components/*",
  ],
  message:
    "app/tokens/ and app/database/ import nothing from the layers above them.",
};

const SCREENS = {
  group: ["~/routes/*", "**/routes/*"],
  message: "app/tokens/ and app/database/ import nothing from a screen.",
};

const WRITES = {
  group: ["~/database/writes", "**/database/writes"],
  message:
    "Every write goes through the rules in app/tokens/: only they call app/database/writes.",
};

const DATA = {
  group: ["~/database/*", "!~/database/types"],
  message:
    "The browser's code takes only types from app/database/ (database/types).",
};

const RULES = {
  group: ["~/tokens/*", "**/tokens/*"],
  message:
    "app/database/ imports nothing from the rules (seed.ts is the one exception).",
};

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

  // The layers. Imports point one way: screens → server → tokens → database.
  // The two lower layers are plain modules: they must run, and be tested,
  // without the framework. AGENTS.md, "Rules that must hold", rules 1 and 2.
  //
  // ESLint does not add up the options of one rule across blocks: for a file
  // that two blocks match, the later block's options replace the earlier
  // one's. So each block below carries everything that holds for its files.
  {
    // Everything in the two lower layers, tests included. A test may reach
    // across these two layers to make real data, but never into a screen.
    files: ["app/tokens/**", "app/database/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [FRAMEWORK, SCREENS] }],
    },
  },
  {
    // The rules know nothing above them.
    files: ["app/tokens/**"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [FRAMEWORK, ABOVE] }],
    },
  },
  {
    // The data knows nothing above it, the rules included.
    files: ["app/database/**"],
    ignores: ["**/*.test.ts", "app/database/seed.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [FRAMEWORK, ABOVE, RULES] },
      ],
    },
  },
  {
    // The one exception: the sample lines are written through grant() and
    // spend(), so that they obey the rules like every later line.
    files: ["app/database/seed.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [FRAMEWORK, ABOVE] }],
    },
  },
  {
    // Every write goes through the rules: nothing above them calls the steps
    // of a write itself.
    files: ["app/routes/**", "app/server/**", "app/root.tsx"],
    ignores: ["**/*.test.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [WRITES] }] },
  },
  {
    // What may reach a browser takes nothing from the data but its types.
    files: ["app/ui/**", "app/components/**"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [WRITES, DATA] }],
    },
  },
  {
    // Every SQL statement and every transaction is in app/database/. Tests
    // may write SQL: they damage a database on purpose.
    files: ["app/**/*.{ts,tsx}"],
    ignores: ["app/database/**", "**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.property.name=/^(prepare|exec|pragma|transaction)$/]",
          message:
            "SQL and transactions live in app/database/. (This also catches a regular expression's exec(): use match() there.)",
        },
      ],
    },
  },
]);
