import ignores from "@vllnt/eslint-config/ignores";
import react from "@vllnt/eslint-config/react";

export default [
  ...ignores,
  ...react,
  {
    // Config files sit outside the build tsconfig.
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.lint.json",
        projectService: false,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
];
