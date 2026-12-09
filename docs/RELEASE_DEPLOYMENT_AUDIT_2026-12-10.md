# 第三轮审计：发布工作流与部署失败安全

- 审计日期：2026-12-10
- 仓库：`lanline123/NexTrade-Postgres`
- 基线：从当前 main 创建本审计分支
- 范围：GitHub Actions 发布工作流、前端/后端 Release 产物发布、Admin/PC 服务器部署脚本。
- 性质：静态代码审计；未触发生产发布、未连接服务器、未执行部署或故障注入。

## 1. 执行摘要

本轮发现 2 项 P1 发布/部署风险、2 项 P2 可复现性与供应链治理问题。

最重要的结论：
- 多个具有 `contents: write` 的手动发布 workflow 没有限制只能从 main 或受保护 tag 发布。workflow_dispatch 可以选择运行 ref，工作流默认 checkout 该 ref，随后直接创建 Release 并上传二进制/前端包。
- Admin / PC 部署脚本使用 `set -u` 而不是 fail-fast 模式；关键备份、解包、停止/启动服务等命令失败后可能继续执行。回滚主要依赖最终健康检查，不覆盖所有中间步骤。

## 2. P1：发布工作流允许从任意选定 ref 创建 Release

**涉及文件**
- `.github/workflows/build-rust.yml`
- `.github/workflows/build-admin.yml`
- `.github/workflows/build-pc.yml`
- `.github/workflows/build-h5.yml`

**证据**
- 四个 workflow 均以 `workflow_dispatch` 作为触发方式。
- 四个 workflow 在 workflow 级声明 `permissions: contents: write`。
- workflow 使用 `actions/checkout@v4`，没有显式指定受保护的 `ref`。
- 构建结束后直接使用 `secrets.GITHUB_TOKEN` 调用 GitHub Releases API 创建 release 并上传构建资产。
- 未看到 `if: github.ref == 'refs/heads/main'`、受保护 tag 校验或 Environment approval gate。

**风险**
- 手动运行 workflow 时可以选择非 main 分支作为运行 ref。该分支代码会被 checkout、构建，并由具备 contents:write 的 token 发布为 Release。
- 如果分支包含未经审查的源码或 workflow 修改，可能把未审查产物发布到仓库 Release。
- `build-rust.yml` 的 tag 名称由 `GITHUB_RUN_NUMBER` 生成，不体现来源分支或 commit；审计和追溯需要依赖 Release 正文中的 SHA。

**建议**
1. 对发布 job 加强制 ref gate：只允许受保护的 main 或经过验证的签名/受保护 tag。
2. 把构建和发布拆成独立 jobs；构建 job 只授予 `contents: read`，发布 job 才授予 `contents: write`。
3. Release 发布使用 GitHub Environment，并要求人工审批。
4. 发布前校验 workflow 来源 ref、commit SHA、版本号与 changelog；将 commit SHA、源码 ref、工具链版本、产物 SHA256 写入 provenance。
5. 增加 workflow 测试：非 main ref 必须无法发布；只允许受控 ref 走发布 job。

**验证边界：** 本轮只确认 workflow 缺少 ref 限制；未实际触发非 main 发布，也未证明已有未授权用户能运行这些 workflow。

## 3. P1：Admin / PC 部署脚本关键步骤失败后可能继续

### DEPLOY-001：Admin 静态站部署缺少失败即停与备份校验

文件：`tools/deploy-admin.sh`

**证据**
- 脚本设置 `set -u`，未启用 `set -e` / `pipefail`。
- `tar -czf "$BK"...` 备份命令执行后只打印文件大小，没有校验备份是否成功或是否包含预期文件。
- `tar -xzf "$BUNDLE" -C "$APP"` 只打印 `extract_rc`，即使解包失败仍继续健康检查。
- 只有最终 HTTP 状态不为 200 时才执行 rollback。
- HTTP 200 只能证明站点根路径返回成功，不能证明新 bundle 已完整部署、关键资源完整或运行的是新版本。

**风险**
- 备份失败后继续部署，可能失去可靠回滚点。
- 解包失败但旧 index / 旧资源仍能返回 200 时，脚本可能将不完整部署报告为成功。
- 解包过程可能已覆盖部分静态文件；最终健康检查无法证明资源版本一致。

**建议**
1. 启用 `set -Eeuo pipefail` 并安装统一 `trap`。
2. 先把 bundle 解包到同文件系统临时目录，验证 index、assets、404 等必需文件及 manifest。
3. 校验备份存在、非空且文件清单完整后，才允许切换。
4. 使用目录级原子切换或版本目录 + symlink，避免原地覆盖导致混合版本。
5. 健康检查同时验证 build id / manifest / 核心静态资源，而不是仅 HTTP 200。
6. 任意阶段失败均执行回滚，并验证回滚版本健康；回滚失败必须以非零状态和明显告警退出。

### DEPLOY-002：PC 部署脚本在停止、清理、解包、启动失败时仍可能继续

文件：`tools/deploy-pc.sh`

**证据**
- 脚本仅设置 `set -u`。
- `systemctl stop "$SERVICE"` 后只打印返回码，不根据失败状态中止。
- 随后直接 `rm -rf "$APP/.next"`，再执行 `tar -xzf "$BUNDLE"`，只打印解包返回码。
- `systemctl start "$SERVICE"` 后只打印返回码。
- 只有最终健康检查失败才执行 rollback。
- 备份大小检查存在，但无法替代备份内容校验和解包前预检。

**风险**
- 停服失败时仍清理构建目录，可能在服务仍运行时修改其文件。
- 解包失败后继续启动，可能造成服务不可用或加载不完整产物。
- 任何未被最终 HTTP 检查捕获的错误都可能使脚本错误报告成功。

**建议**
1. 使用 fail-fast + trap，显式检查 stop、extract、start、health 每一步。
2. 在停服前将新构建解压到临时目录，并验证 `.next/BUILD_ID`、静态资源和部署信息。
3. 保留当前运行版本目录，切换使用原子 rename / symlink；失败恢复旧版本。
4. 对回滚后的服务状态和 Build ID 做验证。
5. 部署日志写入独立文件，包含新旧 commit SHA、Build ID、bundle SHA256、开始/结束时间和每一步结果。

## 4. P2：发布构建仍有锁文件回退与环境复现问题

**涉及文件**
- `.github/workflows/build-admin.yml`
- `.github/workflows/build-pc.yml`
- `.github/workflows/build-h5.yml`

**证据**
- 当前 main 版本三个 workflow 仍出现 `npm ci ... || npm install ...`。
- Admin workflow 还通过 `npm install sass --no-save` 动态安装共享构建工具，未由明确锁定的依赖输入完全控制。
- Node 版本固定为 22，但未在 workflow 中固定具体 patch 版本。

**影响**
- 锁文件安装失败后静默转入非锁定安装，可能使同一 commit 多次构建得到不同依赖树。
- 动态安装 Sass 可能拉取不同版本，影响 Admin CSS 产物。
- 仅固定 Node major 不保证完全一致的构建运行时。

**状态**
- 前端 CI PR #2 已提出移除相关静默回退；但该 PR 仍未合并到 main。故当前 main 发布 workflow 的风险仍然存在，须在 PR #2 同步 main、验证并合并后才能关闭。
- Sass 共享依赖方案需要进一步明确由哪个 lockfile 管理，避免临时依赖漂移。

## 5. P2：第三方 Actions 与构建工具未完全锁定到不可变版本

**证据**
- 多个 workflow 使用 `actions/checkout@v4`、`actions/setup-node@v4`、`actions/upload-artifact@v4` 等 tag 引用。
- Rust 工具链在部分 workflow 中使用 `stable`，安装器由网络下载；sccache 使用版本 tag 下载。
- workflow 未统一输出完整工具链版本与依赖来源清单。

**影响**
- Tag 引用和 stable channel 不是不可变输入；上游更新可能改变未来构建行为。
- 发生供应链事件时，较难重现历史产物。

**建议**
1. 关键 Actions 逐步 pin 到完整 commit SHA，并保留版本注释。
2. 固定 Rust toolchain、Node patch、Zig、cargo-zigbuild、sccache 等版本。
3. 输出 SBOM / build provenance；产物同时保留 commit SHA 和依赖锁文件 hash。
4. 建立依赖更新机器人与受控升级流程，不建议长期冻结所有工具版本。

## 6. 本轮额外观察

- `build-rust.yml` 具备 SHA256 产物校验文件，这是优点；但 checksum 由同一构建流程生成，不等同于签名或来源证明。
- `build-backend.yml` 仅有 `contents: read` 并上传短期 artifact，权限边界优于直接发布 Release 的 workflow。
- `tools/deploy-admin.sh` 和 `tools/deploy-pc.sh` 都以 HTTP 200 作为主要健康判据，缺少版本标识验证。
- 本轮没有实际检查服务器 systemd unit、Nginx 配置、文件系统挂载和服务用户权限；这些需要单独运行环境审计。

## 7. 建议执行顺序

| 顺序 | 独立 PR | 验收标准 |
|---|---|---|
| 1 | Release ref gate 与权限最小化 | 非受控 ref 无法创建 Release；发布 job 单独持有 write 权限 |
| 2 | Admin / PC 部署脚本 fail-safe | 每个阶段故障注入均能回滚并验证旧版本健康 |
| 3 | 锁文件安装与 Sass 依赖治理 | 所有发布构建只使用可复现锁定依赖 |
| 4 | Actions / toolchain pinning | 构建输入可追溯、可重复 |
| 5 | 部署运行环境核查 | systemd / Nginx / 文件权限 / 运行用户有可复现检查 |

## 8. 审计边界

- 本轮仅静态读取 main 的 workflow 与部署脚本。
- 未修改 workflow 或部署脚本；未触发 Release、未上传生产产物。
- 未在服务器执行脚本，也未做故障注入。
- 本文结论描述代码层风险，不代表已经发生生产事故。
- 修复必须通过独立 PR、自动化测试和受控部署演练验收。
