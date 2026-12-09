# 工程规范基线 PR-standards-01（2026-12-10）

- 来源：`docs/ENGINEERING_STANDARDS_AUDIT_2026-12-10.md` §2、§3（PR-standards-01）。
- 基线：`main`（盘点于 `4fd4e62`，以推送时最新 HEAD 为准；见文末注）。
- 性质：只做加法的可机器执行基线——新增配置与脚本，不重构旧代码、不全仓启用
  error、不改任何 `.github/workflows` 文件、不碰锁文件与支付/安全逻辑。

## 1. 现状盘点

| 项目 | TS | 现有脚本 | 缺口（本线补齐） | 未补（原因） |
|---|---|---|---|---|
| admin-semi | 5.7.2 | build（含 `tsc -b`）、verify:*/i18n:check/audit:api | `typecheck`（`tsc -b`）、`lint`、`lint:css`、`format:check` | `test`：0 tests，见 PR-standards-08 |
| pc-semi | 5.6.3 | build、typecheck、audit:* | `lint`、`format:check` | `test`：0 tests；`lint:css`：0 个 .css 文件，.scss 待 postcss-scss |
| pos-semi | 5.7.2 | build（`tsc --noEmit` + vite） | `typecheck`（`tsc --noEmit`）、`lint`、`lint:css`、`format:check` | `test`：0 tests |
| uniapp-react | 5.4.0 | typecheck、test（vitest）、build:h5/weapp | `lint`、`lint:css`、`format:check` | —（test 脚本已存在，但 CI 未运行，见 quality-gates.json） |
| auth-semi | —（纯 JS） | 仅 `start` | `check`（`node --check` 4 个源文件）、`lint`、`format:check` | `test`：0 tests；无构建步骤 |
| rust | — | —（CI 侧） | 本线不加脚本，只核查报告（§5） | fmt/clippy 接线见 PR-standards-03 |

核对结果（与审计一致）：

- 全仓无 `.editorconfig`、无 Prettier/ESLint/Stylelint 配置、无根 `package.json`。
- TS 次版本确不一致：admin 5.7.2、pc 5.6.3、pos 5.7.2、uniapp 5.4.0（各项目独立锁文件，不强制统一）。
- 测试文件 30 个，全部位于 `uniapp-react`；admin/pc/pos/auth 均为 0 tests。
- 锁文件：4 个前端项目各有 `package-lock.json`；auth-semi 零依赖、无锁文件。
- CI 矩阵（PR #2）：`frontend-pr-checks.yml` 四个 job（admin build / pc typecheck+build /
  h5 typecheck+build / pos build），Node 22；`check-rust.yml` 跑 `cargo check` + `cargo test`。
- `frontend-pr-checks` 未包含 auth-semi；`npm test` 未在任何 CI job 中运行。

## 2. 风格实测与配置决策

对各项目 `src/**` 的实测（抽样前 400 文件，行级统计）：

| 项目 | 缩进 | 引号 | 行 >100 占比 | 决策 |
|---|---|---|---|---|
| admin-semi | 2 空格 24248 行 / 4 空格 19303 行（混合） | 单引号为主（约 38777 次 / 双引号约 15977 次） | 2.6% | 2 空格 + 单引号 |
| pc-semi | 2 空格为主 | 单引号为主 | 4.2% | 2 空格 + 单引号 |
| pos-semi | 2 空格为主 | 单双引号接近（568 / 499） | 2.4% | 2 空格 + 单引号（与 admin/pc 一致） |
| uniapp-react | 4 空格（2 空格行数为 0） | 双引号（约 15204 次 / 单引号约 26 次） | 5.1% | 4 空格 + 双引号（override） |

- `printWidth: 100`：>100 行占比 2.4%–5.1%，>80 行占比约 7%–10%，取 100 为折中。
- CRLF 文件：0；Tab 缩进行：0；抽样缺末尾换行：admin 1/200、pc 2/200、pos 0/200、
  uniapp 34/200（`.editorconfig` + Prettier `endOfLine: lf` 覆盖）。
- `.editorconfig` 与 `.prettierrc.json` 的口径一致（含 uniapp-react 4 空格例外）；
  风格收敛与否由 PR-standards-02 裁定，本线不格式化任何旧文件。

## 3. 基线数字（grep 代理统计）

> 方法说明：受「本地严禁构建、克隆内容不执行」纪律约束，本线未在本地对全仓
> 运行 ESLint/Stylelint/Prettier；下表为 `grep` 代理统计（模式见各行），
> 用于决定 error/warn 分级，不代表逐规则精确计数。精确的 per-rule 计数
> 由 PR-standards-02 在首次 CI lint 运行时回收（届时以 JSON 报告为准）。

| 规则 / 模式 | admin | pc | pos | uniapp | auth | 合计 | 分级 |
|---|---|---|---|---|---|---|---|
| `: any`（`no-explicit-any` 代理） | 1209 | 184 | 0 | 1758 | — | 3151 | warn |
| `as any`（同上） | 240 | 116 | 0 | 628 | — | 984 | warn |
| `console.*`（`no-console` 代理） | 8 | 0 | 0 | 372 | 3 | 383 | warn |
| 松散 `==` / `!=`（`eqeqeq` 代理，排除 `===`/`!==`） | 95 | 51 | 0 | 437 | — | 583 | warn |
| `debugger` | 0 | 0 | 0 | 0 | 0 | 0 | **error** |
| `var` 声明 | 0 | 0 | 0 | 0 | 0 | 0 | **error** |
| `TODO` / `FIXME` | — | — | — | — | — | 90 | 仅统计，未设规则 |
| `eslint-disable` 注释（无配置时休眠） | — | — | — | — | — | 454 | 仅统计，配置生效后复核 |

- `react-hooks/rules-of-hooks`：error（正确性规则；旧代码违规即真实 bug，CI 未接线前不判红）。
- `react-hooks/exhaustive-deps`、`@typescript-eslint/no-unused-vars`、
  `@typescript-eslint/no-non-null-assertion`：warn。
- Stylelint（`*.css`，全仓 178 个：admin 155、pos 19、uniapp 4、pc 0）：
  规则全部 `defaultSeverity: warning`；`.scss` 476 个 + `.less` 4 个暂不覆盖
  （需 postcss-scss / postcss-less，待 PR-standards-02）。
- `no-explicit-any` 的 4135 处（`: any` 3151 + `as any` 984）是最大历史债务；
  「新增/修改行严格」由 PR-standards-02 在 CI 做 diff 作用域后启用。

## 4. 落地文件

新增：

- `.editorconfig`、`.prettierrc.json`、`.prettierignore`
- `eslint.config-base.mjs`（共享工厂函数，不 import 任何 npm 包）、
  `admin-semi/eslint.config.mjs`、`pc-semi/eslint.config.mjs`、
  `pos-semi/eslint.config.mjs`、`uniapp-react/eslint.config.mjs`、
  `auth-semi/eslint.config.mjs`（纯 JS）
- `.stylelintrc.json`（仅 `*.css`，warning 级）
- `tools/lint.mjs`（lint 工具链自举，过渡方案，见下）
- `quality-gates.json`（项目 / 命令 / required / 受影响路径，与 PR #2 CI 矩阵一致）
- 本文件。

修改（只加脚本 / 只加忽略规则 / 只加一段）：

- `admin-semi/package.json`、`pc-semi/package.json`、`pos-semi/package.json`、
  `uniapp-react/package.json`、`auth-semi/package.json`（均只加 `scripts`，不动依赖与构建语义）
- `.gitignore`（追加 `node_modules/` 忽略规则，防 helper 装入的工具链被误提交）
- `CHANGELOG.md`（只加一段）

### `tools/lint.mjs` 过渡方案说明

ESLint / Stylelint 工具链尚未进入各项目 `devDependencies` + 锁文件（锁文件改动归
PR-standards-02），但 `npm run lint` 从本线起必须可执行。本脚本在 lint 前检查
工具链是否已在项目 `node_modules` 内可解析，缺失时用 `npm install --no-save`
补装 pinned 版本。实测：`package.json` 与 `package-lock.json` 字节不变，只写
`node_modules`。Pinned 版本（已验证存在）：eslint 9.18.0、typescript-eslint 8.24.0、
@eslint/js 9.18.0、eslint-plugin-react-hooks 5.1.0、globals 15.14.0、
prettier 3.5.3、stylelint 16.14.1。PR-standards-02 把依赖钉进 devDependencies +
锁文件后，本脚本退役，各项目 lint 脚本改为直接调用本地二进制。

注意：

- eslint-plugin-react-hooks 5.1.0 的 `configs.recommended` 仍是 eslintrc 旧格式，
  不能直接用于 flat config；基线按官方 flat 用法手动组装插件对象（已实测）。
- `npm install` eslint 9.18.0 时会打印一条 deprecation 提示（9.x 已 EOL）；仅提示，
  不影响使用；版本升级由 PR-standards-02 一并处理。
- Prettier 经 `npx --yes prettier@3.5.3` 直跑（自带解析器，无需安装），不走 helper。

## 5. Rust fmt / clippy 现状核查（只报告，不改代码、不改工作流）

- `rust/crates/Cargo.toml` 已有 `[workspace.lints.clippy]`：`all` / `pedantic` /
  `nursery` / `cargo` = `deny`（另有 5 项 allow），但**没有任何 CI 执行 clippy**。
- `rust/crates/rust-toolchain.toml`：channel `stable`，组件含 rustfmt、clippy、rust-analyzer。
- `check-rust.yml` 安装了 rustfmt + clippy 组件，但只跑 `cargo check` + `cargo test`，
  不跑 `cargo fmt --check` / `cargo clippy`；`build-rust.yml`、`build-backend.yml`、
  `check-scoped.yml` 同样不跑。仓库无 `rustfmt.toml`（用默认风格）。
- grep 代理统计（1388 个 `.rs` 文件，529 个文件含 `.unwrap(`）：
  `.unwrap(` 2252 处、`.expect(` 398 处、`todo!` 0、`unimplemented!` 0、`dbg!` 0、
  `panic!` 54 处。`unwrap` 在生产代码中的分布与测试模块占比需 clippy /
  rustc 数据才能精确拆分，待 PR-standards-03。
- 结论：Rust 的 fmt/clippy 门禁目前只有「配置声明」、没有「执行」；接线见 PR-standards-03。

## 6. 验证证据

本地试验（本机 scratch，仅用自写样本文件 + 注册表包，未对克隆内容执行任何工具）：

- ESLint 基线：在自写样本上验证——warn 级文件（`any` / `console` / 未使用变量）
  4 warnings、退出码 0；error 级文件（`var` / `debugger`）2 errors、退出码 1；
  TS 解析器、`@typescript-eslint`、`react-hooks` 均正常加载。
- `tools/lint.mjs`：在无 `node_modules` 的空项目上验证——自动补装 119 个包、
  `package.json` 校验和不变、lint 正常执行、退出码 0。
- `npm install --no-save`：在独立样本项目上验证——`package.json` /
  `package-lock.json` 字节不变。
- Prettier：在自写样本上验证——`uniapp-react` override（双引号 + 4 空格）生效，
  违规文件被 `--check` 检出（退出码 1）。
- Stylelint：在自写样本上验证——5 warnings、退出码 0（warnings 不判红）。

CI 验证（推送后回收）：

- 本线不改动任何 workflow、不改动任何构建脚本语义；新增配置不被现有 CI 读取。
  推送将触发 `frontend-pr-checks`（改动路径命中 admin/pc/uniapp/pos），
  预期结论 green；回收后把 run 结论补记于此（待填）。
- `frontend-pr-checks` run：待填。
- 首次 CI lint 运行的精确 per-rule 计数：待 PR-standards-02。

## 7. 留给 PR-standards-02 / PR-standards-03 的待办

PR-standards-02（四个前端项目统一 scripts 与 CI matrix）：

1. 把 lint 工具链钉进各项目 `devDependencies` + 锁文件，`tools/lint.mjs` 退役。
2. 把 `lint` / `lint:css` / `format:check` / `typecheck`（独立步骤）接入
   `frontend-pr-checks`（路径触发 + 公共配置变化触发全部项目）。
3. 新增/修改行 error 门禁（diff 作用域）+ 首次 CI 运行的精确 per-rule 计数回收。
4. `.scss` / `.less` 的 Stylelint 覆盖（postcss-scss / postcss-less）。
5. 风格收敛裁定：uniapp-react 4 空格 + 双引号是否保留、admin 混合缩进是否统一、
   `printWidth` 是否调整；`format:check` 是否升为 required。
6. auth-semi 是否接入 CI；`npm test` 接入（uniapp 30 个测试先行）与 0-tests 项目
   的新增测试目标（PR-standards-08）。
7. pc-semi `scripts/` 下约 150 个一次性审计脚本的去留与 lint 作用域。
8. 工具链版本升级（eslint 9.18.0 的 deprecation 提示）。

PR-standards-03（Rust fmt/clippy/test、依赖方向检查）：

1. `cargo fmt --check` 与 `cargo clippy --workspace --all-targets` 接入 CI
   （check-rust 或独立 workflow）。
2. `unwrap` / `expect` 2252 + 398 处的生产/测试拆分与清偿计划。
3. 是否新增 `rustfmt.toml`（当前默认风格）。

其他（非本线范围，盘点时发现、仅记录）：

- 审计 §7 的 `admin-semi/.env` 被跟踪问题（另有 `uniapp-react/.env` 同样被跟踪），
  属 PR-standards-07（secret scanning、环境变量 schema、仓库卫生），本线未读其内容、未改动。
- `admin-semi/package.json` 引用的 `verify-ui.cjs` / `verify-config-regressions.cjs` /
  `smoke-pages.cjs` / `check-i18n.cjs` 在 `admin-semi/scripts/` 中不存在
  （目录下仅 4 个文件）；`verify:*` / `i18n:check` 脚本疑似失效，待核查（非本线范围）。

---

注：盘点基线为 API 读取时的 `main` HEAD `4fd4e62`；推送前已按最新 HEAD 重取
待改文件并逐文件 blob guard，见推送记录。
