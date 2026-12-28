-- 同一会话可再次开启 AI 接待。当前周期以会话字段为准，往期用每轮唯一的
-- 欢迎卡还原。欢迎卡消息 ID 作为记录 ID，尚未写入欢迎卡时用负会话 ID。
-- extend 是 text，旧数据可能不是 JSON，不能直接强转 jsonb。
WITH scoped AS (
    SELECT c.id AS conversation_id, c.user_id, c.user_from, c.ai_cycle_start,
           c.ai_status, c.status, c.ai_handoff_reason, c.last_update_time
    FROM im_conversation c
    WHERE c.shop_id = $1 AND COALESCE(c.is_delete, 0) = 0
      AND c.ai_cycle_start > 0 AND c.ai_cycle_start >= $2
      AND ($5::int IS NULL OR c.id = CASE WHEN $5 < 0 THEN -$5 ELSE
           (SELECT conversation_id FROM im_message WHERE shop_id = $1 AND id = $5) END)
), welcomes AS (
    SELECT m.conversation_id, m.id, m.send_time::bigint AS started
    FROM scoped c JOIN im_message m ON m.conversation_id = c.conversation_id
    WHERE m.shop_id = $1 AND m.type = 2 AND m.servant_id = 0 AND m.status = 1
      AND m.send_time >= $2 AND m.extend ~ '"welcome"\s*:\s*true'
      AND m.extend ~ '"ai"\s*:\s*true'
), starts AS (
    SELECT c.conversation_id, c.ai_cycle_start AS started, COALESCE(min(w.id), -c.conversation_id) AS id
    FROM scoped c LEFT JOIN welcomes w ON w.conversation_id = c.conversation_id AND w.started >= c.ai_cycle_start
    GROUP BY c.conversation_id, c.ai_cycle_start
    UNION ALL
    SELECT w.conversation_id, w.started, w.id
    FROM welcomes w JOIN scoped c USING (conversation_id) WHERE w.started < c.ai_cycle_start
), cycles AS (
    SELECT *, lead(started) OVER (PARTITION BY conversation_id ORDER BY started, id) AS until
    FROM starts
), records AS (
    SELECT r.id, r.started, r.until, c.conversation_id, c.user_id, c.user_from,
           COALESCE(u.nickname, '') AS nickname, COALESCE(u.username, '') AS username,
           CASE WHEN r.until IS NULL THEN c.ai_handoff_reason ELSE COALESCE(h.decision, '') END AS reason,
           CASE WHEN r.until IS NOT NULL THEN
                    CASE WHEN h.decision IS NOT NULL THEN 2 WHEN stats.taken THEN 3 ELSE 1 END
                WHEN c.ai_handoff_reason = 'human_takeover' THEN 3
                WHEN c.ai_status = 2 OR c.ai_handoff_reason <> '' THEN 2
                WHEN c.ai_status = 1 AND c.status = 1 AND greatest(c.last_update_time, r.started, stats.last_reply) >= $4 THEN 0
                ELSE 1 END AS result,
           stats.replies, stats.unhelpful
    FROM cycles r JOIN scoped c USING (conversation_id)
    LEFT JOIN "user" u ON u.user_id = c.user_id
    LEFT JOIN LATERAL (
        SELECT decision FROM ai_reception_log
        WHERE r.until IS NOT NULL AND shop_id = $1 AND conversation_id = c.conversation_id
          AND create_time >= r.started AND create_time < r.until
          AND decision IN ('buyer_asks_human','sensitive_word','refund_intent','unsupported_type','ai_miss','ai_error')
        ORDER BY create_time, id LIMIT 1
    ) h ON true
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE m.servant_id = 0 AND m.extend ~ '"ai"\s*:\s*true'
                                 AND m.extend ~ '"canFeedback"\s*:\s*true') AS replies,
               -- 评价先写消息，再尽力同步台账。两者不一致时以消息为准。
               count(*) FILTER (WHERE m.servant_id = 0 AND COALESCE(
                   substring(m.extend FROM '"feedback"\s*:\s*"(up|down)"') = 'down', f.helpful = 0
               )) AS unhelpful,
               max(m.send_time) FILTER (WHERE m.servant_id = 0) AS last_reply,
               bool_or(m.servant_id > 0) AS taken
        FROM im_message m LEFT JOIN ai_message_feedback f
          ON f.message_id = m.id AND f.shop_id = $1 AND f.conversation_id = m.conversation_id
        WHERE m.conversation_id = c.conversation_id AND m.shop_id = $1 AND m.status = 1 AND m.type = 2
          AND m.send_time >= r.started AND (r.until IS NULL OR m.send_time < r.until)
    ) stats
    WHERE r.started >= $2 AND r.started < $3 AND ($5 IS NULL OR r.id = $5)
)
