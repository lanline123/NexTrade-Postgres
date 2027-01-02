#!/bin/bash
# 在已配置 PostgreSQL 客户端认证的环境执行，结果仅保存在本机。
set -euo pipefail
umask 077
out=$(mktemp "${TMPDIR:-/tmp}/nextrade-pks.XXXXXXXX")
echo "Output: $out"
{
PSQL=(psql -d nextrade -X -A -t -F "|")
ok=1
if ! "${PSQL[@]}" -c "
SELECT c.relname AS tbl, a.attname AS pkcol, format_type(a.atttypid, a.atttypmod) AS pktype
FROM pg_class c
JOIN pg_index i ON c.oid = i.indrelid AND i.indisprimary
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
ORDER BY c.relname, a.attnum;
" > "$out"; then
    ok=0
    echo "=== psql FAILED: nextrade-pks.tsv may be incomplete (stderr above) ==="
fi
echo "=== pk rows ==="
wc -l "$out"
echo "=== sample ==="
head -8 "$out"
echo "=== collect_shop duplicates check ==="
"${PSQL[@]}" -c "SELECT count(*) AS total, count(DISTINCT (user_id, shop_id)) AS distinct_pairs FROM collect_shop;" 2>&1 | head -3
echo "=== collect_shop indexes ==="
"${PSQL[@]}" -c "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='collect_shop';" 2>&1 | head -10
if [ "$ok" -eq 1 ]; then
    echo "PGOPS_DONE"
else
    echo "PGOPS_FAILED"
    exit 1
fi
} 2>&1
