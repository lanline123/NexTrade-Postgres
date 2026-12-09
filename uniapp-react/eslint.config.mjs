// NexTrade ESLint 基线（PR-standards-01）：规则见 ../../eslint.config-base.mjs；
// 工具链由 tools/lint.mjs 按需安装（npm install --no-save，不动 package.json/lockfile），
// 依赖进 devDependencies + 锁文件后由 PR-standards-02 接管。
// 作用域：src + Taro 配置（config/*.ts）+ babel / vitest 配置。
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
    'config/*.ts',
    'babel.config.js',
    'vitest.config.ts',
  ],
  nodeFiles: ['config/*.ts', 'babel.config.js', 'vitest.config.ts'],
});
