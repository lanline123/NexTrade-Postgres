'use client';

/**
 * 订单详情「上游货源交付」区（我方新增）：调 order/upstream/delivery，
 * 该订单含上游行时逐行展示——处理中（服务处理中）/ 已完成（stock 型展示
 * items 交付内容带复制；buff 型展示 resultText）/ 采购失败（errorZh）。
 * link 模式行另展示履约链接入口（打开 + 复制，凭链接填单消耗额度）。
 * 无上游行时不渲染，与虚拟商品/电子卡交付区共存不冲突。
 */
import { useEffect, useState } from 'react';
import { Toast } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import { fetchUpstreamDelivery, upstreamStatusKind, type UpstreamDeliveryRow } from '@/lib/upstream';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      style={{
        flexShrink: 0,
        padding: '2px 10px',
        fontSize: 12,
        cursor: 'pointer',
        borderRadius: 6,
        border: '1px solid var(--semi-color-border, #d9d9d9)',
        background: 'var(--semi-color-bg-2, #fff)',
      }}
      onClick={() => {
        void copyText(text).then((ok) => {
          if (ok) {
            setCopied(true);
            Toast.success(t('已复制'));
          } else {
            Toast.error(t('复制失败，请手动复制'));
          }
        });
      }}
    >
      {copied ? t('已复制') : t('复制')}
    </button>
  );
}

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  processing: { color: '#b7791f', bg: '#fdf6e0' },
  done: { color: '#1e7d32', bg: '#e8f5e9' },
  failed: { color: '#c0392b', bg: '#fdecea' },
};

export default function UpstreamDeliverySection({ orderId, deliveredItems = [] }: { orderId: number; deliveredItems?: Array<number | undefined> }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<UpstreamDeliveryRow[]>([]);

  useEffect(() => {
    if (!orderId) return undefined;
    let alive = true;
    fetchUpstreamDelivery(orderId)
      .then((result) => {
        if (alive) setRows(result);
      })
      .catch(() => {
        /* 无上游行/接口失败时整区不渲染 */
      });
    return () => {
      alive = false;
    };
  }, [orderId]);

  // 本地卡组也会登记货源记录。已在卡密区展示的行无需再显示空的交付框。
  const visibleRows = rows.filter((row) =>
    !deliveredItems.includes(row.orderItemId) || upstreamStatusKind(row.status, row) !== 'done' ||
    row.items?.length || row.resultText || row.fulfillUrl || row.errorZh,
  );
  if (!visibleRows.length) return null;

  return (
    <div className="page-info-body">
      <div className="sub-title">{t('上游货源交付')}</div>
      <div style={{ marginTop: 16 }}>
        {visibleRows.map((row, index) => {
          const kind = upstreamStatusKind(row.status, row);
          const style = STATUS_STYLE[kind];
          const statusText = kind === 'done' ? t('已完成') : kind === 'failed' ? t('采购失败') : t('服务处理中');
          return (
            <div
              key={row.orderItemId || index}
              style={{
                border: '1px solid var(--semi-color-border, #e8e8e8)',
                borderRadius: 6,
                padding: '10px 12px',
                marginBottom: 10,
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: 12,
                    color: style.color,
                    background: style.bg,
                  }}
                >
                  {statusText}
                </span>
                {kind === 'processing' ? <span style={{ color: '#999' }}>{t('服务处理中，请耐心等待')}</span> : null}
              </div>

              {kind === 'failed' && row.errorZh ? (
                <div style={{ color: '#c0392b' }}>{row.errorZh}</div>
              ) : null}

              {kind === 'done' && (row.items || []).length ? (
                <div>
                  {(row.items || []).map((content, itemIndex) => (
                    <div
                      key={itemIndex}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        marginBottom: 6,
                        borderRadius: 6,
                        background: 'var(--semi-color-fill-0, #fafafa)',
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>{content}</span>
                      <CopyButton text={content} />
                    </div>
                  ))}
                </div>
              ) : null}

              {kind === 'done' && row.resultText ? <div style={{ whiteSpace: 'pre-wrap' }}>{row.resultText}</div> : null}

              {row.afterPayment && row.fulfillUrl ? (
                <a href={row.fulfillUrl}>{t('填写履约信息')}</a>
              ) : row.fulfillUrl ? (
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <a
                      href={row.fulfillUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: 'var(--semi-color-link, #0064fa)',
                      }}
                    >
                      {t('履约链接')}：{row.fulfillUrl}
                    </a>
                    <a href={row.fulfillUrl} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0, color: 'var(--semi-color-link, #0064fa)' }}>
                      {t('打开')}
                    </a>
                    <CopyButton text={row.fulfillUrl} />
                  </div>
                  <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>
                    {t('凭此链接打开页面填单即可消耗额度完成履约，无需再次下单。')}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
