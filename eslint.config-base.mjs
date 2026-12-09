// NexTrade ESLint 统一规则基线（PR-standards-01；审计 B §3 / PR-standards-01）。
//
// 设计约束（见 docs/ENGINEERING_STANDARDS_BASELINE_2026-12-10.md）：
// - 只用非类型感知规则（typescript-eslint recommended，不含 recommended-type-checked），
//   不依赖 tsconfig 与项目类型信息，单文件可跑；类型感知规则待 PR-standards-02。
// - error 只给经全仓 grep 证实为零违规的规则（no-var、no-debugger）；其余一律 warn。
//   新增/修改行的 error 门禁由 PR-standards-02 在 CI 做 diff 作用域后启用，
//   本线绝不为了过门禁批量改旧代码。
// - 本文件不 import 任何 npm 包（纯数据 + 工厂函数），由各项目的 eslint.config.mjs
//   传入插件对象；工具链只需装进各项目 node_modules，无需根 package.json。
//   工具链由 tools/lint.mjs 按需安装（npm install --no-save，不动 package.json/lockfile）。
export function createNexTradeEslintConfig(options) {
  const {
    js,
    tseslint,
    reactHooks,
    globals,
    // 该项目要 lint 的文件（相对项目根目录的 glob，ESLint 按此作用域执行）。
    files,
    // 走 Node globals 的文件（构建脚本、配置文件等）。
    nodeFiles = [],
    // 仅 Node 环境的项目（如 auth-semi）传入 { ...globals.node }。
    globalsOverride = null,
    extraRules = {},
  } = options;

  // 注意：files 里多为 brace 展开 glob（如 src/**/*.{ts,tsx,js,jsx}），
  // 不能用简单的 includes('.ts') 判断（'.' 后面跟的是 '{'）；用 token 匹配。
  const TS_TOKEN = /(^|[^A-Za-z0-9_.])(ts|tsx|mts|cts)([^A-Za-z0-9_]|$)/;
  const tsFiles = files.filter((f) => /\.(ts|tsx|mts|cts)$/.test(f) || TS_TOKEN.test(f));
  const baseGlobals = globalsOverride ?? { ...globals.browser, ...globals.node };

  const configs = [
    {
      ignores: [
        '**/node_modules/**',
        '**/dist/**',
        '**/.next/**',
        '**/coverage/**',
        '**/*.min.js',
        '**/public/**',
      ],
    },
    // 基础语言选项：浏览器 + Node 全局并存是基线期的务实选择
    //（src 内偶有 process.env / 构建期变量引用；收紧待 PR-standards-02）。
    {
      files,
      languageOptions: {
        ecmaVersion: 2023,
        sourceType: 'module',
        globals: baseGlobals,
      },
    },
  ];

  if (js) {
    configs.push({ files, ...js.configs.recommended });
  }

  if (tseslint) {
    // typescript-eslint recommended（非类型感知）本身带 files 作用域，
    // 这里收敛到本项目的 files，避免把项目外 / scripts 杂项文件卷进来。
    for (const entry of tseslint.configs.recommended) {
      configs.push({ ...entry, files: tsFiles.length > 0 ? tsFiles : files });
    }
    configs.push({
      files: tsFiles.length > 0 ? tsFiles : files,
      rules: {
        // 基线数字（2026-12-10 grep 代理统计）：`: any` 3151 处 + `as any` 984 处，
        // 全仓合计 4135 处，error 会直接判红旧代码，故先 warn。
        '@typescript-eslint/no-explicit-any': 'warn',
        '@typescript-eslint/no-unused-vars': [
          'warn',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/no-non-null-assertion': 'warn',
        '@typescript-eslint/no-require-imports': 'warn',
      },
    });
  }

  if (reactHooks) {
    // 注意：eslint-plugin-react-hooks 5.x 的 configs.recommended 仍是 eslintrc
    // 旧格式（plugins 为字符串数组），不能直接用于 flat config；这里按官方
    // flat 用法手动组装插件对象（rules-of-hooks error、exhaustive-deps warn）。
    configs.push({
      files,
      plugins: { 'react-hooks': reactHooks },
      rules: {
        'react-hooks/rules-of-hooks': 'error',
        'react-hooks/exhaustive-deps': 'warn',
      },
    });
  }

  // 共享规则层：error 只给全仓零违规项（no-var、no-debugger 均经 grep 证实为 0）。
  configs.push({
    files,
    rules: {
      'no-var': 'error',
      'no-debugger': 'error',
      // 基线数字（2026-12-10 grep 代理统计）：console.* 383 处、
      // 松散 ==/!= 583 处，先 warn。
      'no-console': 'warn',
      eqeqeq: ['warn', 'always', { null: 'ignore' }],
      'no-empty': 'warn',
      'prefer-const': 'warn',
      ...extraRules,
    },
  });

  if (nodeFiles.length > 0) {
    configs.push({
      files: nodeFiles,
      languageOptions: { globals: { ...globals.node } },
    });
  }

  return configs;
}
