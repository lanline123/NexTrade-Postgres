# tools/maintenance — 历史资产归档

本目录存放已退出日常使用、仅作历史留存的脚本与 SQL。2026-12-10 按用户裁定（甲）
从仓库根 `scratch/` 与 `rust/` 移入，文件内容逐字节未改（blob 不变）。

## scratch-2026-11/

2026-11 的部署 / 热更新 / 验证脚本（原 `scratch/`），属部署历史。HANDOVER
（§12.4、§21.3、§21.5、§22.4 等）点名引用其中 8 个，引用路径已同步更新为本目录。
个别脚本内部仍写有旧 `scratch/` 路径（如截图输出路径、用法注释），系原样归档，未改。

## MySQL 一次性 SQL（禁止作迁移入口）

- `tmp_alters_3307.sql`
- `fix_audit_defaults.sql`
- `数据库兼容修正.sql`

三份均为 Java / MySQL 时代的一次性数据修正脚本（MySQL 方言），已执行、不再执行。
后端现为 PostgreSQL-only，正式迁移走 `rust/deploy/`；禁止把这三份 SQL 当作
自动迁移入口（审计 B §5）。
