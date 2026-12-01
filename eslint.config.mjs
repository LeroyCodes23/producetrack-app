import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

const eslintConfig = [
  { ignores: ["deploy/**"] },
  ...nextVitals,
  ...nextTypeScript,
  {
    files: ["**/*.cjs", "test scripts/manuals/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];

export default eslintConfig;
