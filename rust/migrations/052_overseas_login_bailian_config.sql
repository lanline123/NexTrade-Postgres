-- 跨境六家第三方登录 + 阿里云百炼翻译配置种子【原版有·v5.8.66/v6.0.1】。
-- 键名与 v6 种子逐字一致（V20261124_1002 登录六家、V20261201_1000 百炼）；
-- 开关默认 0-关闭、凭据默认空，重复执行保留现有有效值。
-- 迁移 052（能力批 C2 合并统一编号）。
-- 部署时先执行本 SQL 再发后端（auto_migrate=false）。
BEGIN;

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'appleLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'appleLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'appleClientId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'appleClientId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'appleTeamId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'appleTeamId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'appleKeyId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'appleKeyId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'applePrivateKey', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'applePrivateKey' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'appleRedirectUri', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'appleRedirectUri' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'microsoftLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'microsoftLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'microsoftClientId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'microsoftClientId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'microsoftClientSecret', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'microsoftClientSecret' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'microsoftTenantId', 'common', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'microsoftTenantId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'tiktokLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'tiktokLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'tiktokClientKey', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'tiktokClientKey' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'tiktokClientSecret', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'tiktokClientSecret' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'amazonLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'amazonLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'amazonClientId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'amazonClientId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'amazonClientSecret', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'amazonClientSecret' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'paypalLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'paypalLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'paypalLoginClientId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'paypalLoginClientId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'paypalLoginClientSecret', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'paypalLoginClientSecret' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'paypalLoginSandbox', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'paypalLoginSandbox' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'instagramLoginOn', '0', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'instagramLoginOn' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'instagramClientId', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'instagramClientId' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'instagramClientSecret', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'instagramClientSecret' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'langBailianApiKey', '', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'langBailianApiKey' AND is_del = 0);

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'langBailianModel', 'qwen-plus', 1795449600, 0, 'system', 1795449600, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'langBailianModel' AND is_del = 0);

COMMIT;
