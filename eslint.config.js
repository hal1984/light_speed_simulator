import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/**"]),
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
  },
  // The eslint-plugin-prettier recommended config enables prettier/prettier as an error
  // and loads eslint-config-prettier to disable conflicting rules. Keep it last.
  prettierRecommended,
);
