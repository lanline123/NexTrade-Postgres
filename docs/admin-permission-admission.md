# 管理端新端点准入清单（FIX1）

新端点（`/adminapi/**`、`/im/**` 受保护面）合入前必须完成四登记，
缺一 CI 对账测试 `all_protected_routes_registered` 红或运行时默认拒绝 403：

1. **权限登记**：重跑 `python3 tools/compat/gen_admin_permissions.py`
   生成 `supplemental_permissions.rs`；敏感域（凭据/资金/AI/配置保存）
   在脚本 `OVERRIDES` 显式核定，不靠推断。权限名优先复用同域既有
   authority 名；新名须同步 authority 种子迁移（admin/shop/vendor 三端）。
2. **作用域校验**：handler 内租户/归属校验（platform_only / scoped_shop_id /
   vendor 作用域），权限登记不替代作用域隔离；供应商作用域永不与
   自营 `shop_id=0` 比对（线下认款教训）。
3. **菜单/检索登记**：admin 菜单入口与功能检索登记（页签/设置项）。
4. **管理日志**：写操作记 admin_log，分类可筛。

白名单（无登记放行）仅限登录与本人自助面，新增须评审并写入
`permissions.rs` 的 `ALLOWLIST` 与生成脚本同步。
