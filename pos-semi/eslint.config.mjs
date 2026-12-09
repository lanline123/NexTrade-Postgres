// NexTrade ESLint 基线（PR-standards-01）：规则见 ../../eslint.config-base.mjs；
// 工具链由 tools/lint.mjs 按需安装（npm install --no-save，不动 package.json/lockfile），
// 依赖进 devDependencies + 锁文件后由 PR-standards-02 接管。
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { createNexTradeEslintConfig } from '../eslint.config-base.mjs';

export default createNexTradeEslintConfig({
  js,
  tseslint,
  reactHooks,
  globals,
  files: ['src/**/*.{ts,tsx,js,jsx}', '*.config.{ts,js,mjs,cjs}', 'vite.config.ts'],
  nodeFiles: ['*.config.{ts,js,mjs,cjs}', 'vite.config.ts'],
});
