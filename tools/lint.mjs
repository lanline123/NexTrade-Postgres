#!/usr/bin/env node
// NexTrade lint 工具链自举（PR-standards-01 过渡方案）。
//
// 背景：ESLint / Stylelint 的工具链尚未进入各项目的 devDependencies + 锁文件
//（锁文件改动归 PR-standards-02），但 lint 脚本从本线起就必须可执行。
// 本脚本在 lint 前检查工具链是否已在项目 node_modules 内可解析，缺失时用
// `npm install --no-save` 补装 pinned 版本——实测 package.json 与
// package-lock.json 字节不变（见基线文档），只写 node_modules。
// PR-standards-02 把依赖钉进 devDependencies + 锁文件后，本脚本退役，
// 各项目 lint 脚本改为直接调用本地二进制。
//
// 用法（在项目目录内执行）：
//   node ../tools/lint.mjs eslint [eslint 参数...]
//   node ../tools/lint.mjs stylelint [stylelint 参数...]
import { execSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const TOOLCHAINS = {
  eslint: [
    'eslint@9.18.0',
    'typescript-eslint@8.24.0',
    '@eslint/js@9.18.0',
    'eslint-plugin-react-hooks@5.1.0',
    'globals@15.14.0',
  ],
  stylelint: ['stylelint@16.14.1'],
};
const ENTRY_PACKAGE = { eslint: 'eslint', stylelint: 'stylelint' };

const tool = process.argv[2];
if (!Object.prototype.hasOwnProperty.call(TOOLCHAINS, tool)) {
  console.error('usage: node ../tools/lint.mjs <eslint|stylelint> [args...]');
  process.exit(2);
}

const projectDir = process.cwd();
const require = createRequire(path.join(projectDir, 'package.json'));
let installed = false;
try {
  require.resolve(ENTRY_PACKAGE[tool]);
  installed = true;
} catch {
  installed = false;
}

if (!installed) {
  console.log(
    `[lint] ${tool} toolchain not found in ${projectDir}/node_modules; ` +
      'installing pinned versions with `npm install --no-save` ' +
      '(package.json / package-lock.json untouched)...',
  );
  execSync(
    `npm install --no-save --no-audit --no-fund ${TOOLCHAINS[tool].join(' ')}`,
    { cwd: projectDir, stdio: 'inherit' },
  );
}

const bin = path.join(projectDir, 'node_modules', '.bin', ENTRY_PACKAGE[tool]);
const result = spawnSync(bin, process.argv.slice(3), {
  cwd: projectDir,
  stdio: 'inherit',
  // Windows 上 .bin 下是 eslint.cmd / stylelint.cmd，必须经 shell 解析；
  // Linux 保持 shell:false。
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
