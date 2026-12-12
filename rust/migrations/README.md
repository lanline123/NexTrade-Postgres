# 迁移规矩（单轨收敛，2026-12-12 DB1）

此前结构变更双轨并行：本目录编号迁移 + `rust/deploy/pg/` 日期脚本，
执行登记分裂（`_tig_migrations` 代码执行器从未在生产启用、
`sys_schema_migration` 靠人工登记），审计定为 P0 治理问题。本规矩收敛为单轨。

## 单轨口径

- **新结构变更只进本目录**，编号 `NNN_<slug>.sql`，NNN 为现有最大编号 +1
  （三位补零；超过 999 自然扩位）。`deploy/pg/` 自 2026-12-12 起冻结，
  只作历史归档（见该目录 README），不再新增文件。
- **登记表唯一事实源 = `sys_schema_migration`**（027 建立，含 sha256）。
  每次部署执行迁移后逐文件登记：filename / sha256（执行时文件内容）/
  product_version / applied_at（Unix 秒）/ applied_by。未登记 = 未执行，
  不许靠探表探列反推后口头确认。
- `_tig_migrations` 与代码内 `run_migrations` 执行器退役：生产
  `auto_migrate=false` 保持不变；执行器按分号切分、剥注释行的实现
  对含分号字符串/函数体必爆，**禁止在生产打开 auto_migrate**，
  执行一律 psql 手工/部署脚本 + 登记。执行器代码删除另行排期，
  删除前其存在不构成第二轨道。

## 历史编号处置（已执行历史不改号）

- **双 007**（`007_delivery_files.sql`、`007_refund_apply_initiator.sql`）：
  两份都已实证执行并在基线回填清单内，**不改名、不合并**；登记以全文件名
  为键，本就不冲突。顺序语义：同号两份互不依赖（已核），新迁移不得依赖
  两者之间的先后。
- **缺 008**：编号空缺保留，**永不补用**（补用会让「008」在历史讨论中
  指向不明）。新编号从当前最大值顺延，空缺不回填。
- **4 份日期命名混排**（`2026-11-18_*` ×3、`2026-11-20_hub_federation_tables.sql`）：
  与 deploy/pg 同名/近名文件重复定义同一批表，属双轨遗留。文件不改名
  （登记 sha 以文件名为键），但自本规矩起日期命名禁止再入本目录；
  这 4 份与 deploy/pg 对应文件的去重处置见 deploy/pg README。
- 今晚各施工线迁移占位号（047/048 多线撞号）合并时由合并线统一编号，
  编号以落 main 的文件名为准，施工线报告里的占位号不作数。

## 新迁移准入清单

文件头必须写清（缺一不合入）：

1. 背景与 provenance 标签（原版有·版本号 / 我方新增 / 原版有·我方改口径）。
2. 幂等性：可重复执行（`IF NOT EXISTS` / `IF EXISTS` / ON CONFLICT），
   或明示不可重复及原因。种子 INSERT 必须有判重依据（唯一键/反查），
   不许裸 INSERT 靠「只跑一次」。
3. 部署顺序：先 SQL 后后端为默认；与后端版本的先后依赖写明。
4. 回滚：回滚语句或「不可回滚 + 原因」（DROP 类必须写）。
5. 登记要求：执行后登记 sys_schema_migration（sha256 以落仓文件为准，
   执行后改文件必须新开迁移，不许改已执行文件内容）。

结构准入（新表/新列，源自 2026-12-12 结构审计 §4/§6）：

- 单号类列建唯一索引；资金日志带 event_key 幂等唯一；状态列加 CHECK 值域。
- 时间列 epoch bigint 或 timestamptz 二选一并在文件头注明单位/时区口径，
  禁 varchar 存时间。
- 禁哨兵默认值冒充 NULL（新列该 NULL 就 NULL）；JSON 用 jsonb 不用 text。
- 禁保留字表名；新表带 PK；引用列建索引。
- 破坏性变更（DROP TABLE/COLUMN、改列类型收窄）走 expand-contract：
  先加新、双写/回填、后删旧，分两个迁移，不许单文件一步到位。

## 与基线的关系

`rust/deploy/pg-baseline/baseline.sql` 是仓内材料拼装的建库基线（生成物）。
新迁移落仓后重跑 `pg-baseline/tools/build_baseline.py` 刷新基线与 manifest，
基线 diff 随迁移同一批提交审阅。生产对账走 pg-baseline README 的
schema_diff 流程，差异处置产出的补漏迁移同样走本目录编号。
