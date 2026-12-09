// NexTrade ESLint 基线（PR-standards-01）：规则见 ../../eslint.config-base.mjs；
// 工具链由 tools/lint.mjs 按需安装（npm install --no-save，不动 package.json/lockfile），
// 依赖进 devDependencies + 锁文件后由 PR-standards-02 接管。
// 作用域：src + 根配置 + package.json 引用的真实构建脚本（copy-semi-css / run-next /
// static-snapshot / audit-pc-coverage / audit-i18n-coverage / check-links）。
// scripts/ 下其余约 150 个一次性审计脚本（_ 前缀）不在基线作用域内，待 PR-standards-02 裁定。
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
  files: [
    'src/**/*.{ts,tsx,js,jsx}',
    '*.config.{ts,js,mjs,cjs}',
    'next.config.mjs',
    'server.js',
    'scripts/{copy-semi-css,run-next,static-snapshot,audit-pc-coverage,audit-i18n-coverage,check-links}.mjs',
  ],
  nodeFiles: [
    '*.config.{ts,js,mjs,cjs}',
    'next.config.mjs',
    'server.js',
    'scripts/{copy-semi-css,run-next,static-snapshot,audit-pc-coverage,audit-i18n-coverage,check-links}.mjs',
  ],
});
