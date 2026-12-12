-- SEO TDK 模板域种子（原版有 · v6.0.1；合并时顺延重编，先 SQL 后后端）
-- seoSiteName 空时回落 shopName/shopTitleSuffix（服务层同口径），
-- 种子只在缺行时写入，不覆盖运营已填值。
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'seoSiteName',
       COALESCE(
           (SELECT biz_val FROM config WHERE biz_code = 'shopName' AND is_del = 0 LIMIT 1),
           (SELECT biz_val FROM config WHERE biz_code = 'shopTitleSuffix' AND is_del = 0 LIMIT 1),
           ''),
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system',
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'seoSiteName');

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'seoShareImage', '',
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system',
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'seoShareImage');

INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'seoTemplates', '{}',
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system',
       EXTRACT(EPOCH FROM NOW())::bigint, 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'seoTemplates');
