// NexTrade ESLint 基线（PR-standards-01）：规则见 ../../eslint.config-base.mjs；
// 工具链由 tools/lint.mjs 按需安装（npm install --no-save，不动 package.json/lockfile），
// 依赖进 devDependencies + 锁文件后由 PR-standards-02 接管。
// auth-semi 为零依赖纯 Node 服务：只用 @eslint/js + Node globals，不引 TS / React 规则。
import js from '@eslint/js';
import globals from 'globals';
import { createNexTradeEslintConfig } from '../eslint.config-base.mjs';

export default createNexTradeEslintConfig({
  js,
  tseslint: null,
  reactHooks: null,
  globals,
  files: ['src/**/*.js'],
  globalsOverride: { ...globals.node },
});
