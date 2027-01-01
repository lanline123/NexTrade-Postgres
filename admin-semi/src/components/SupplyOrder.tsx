import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Cloud, KeyRound, Trash2, ChevronRight } from 'lucide-react';
import { SupplyRow } from './ProductSupply';
import type { UpstreamBindingRow as Binding } from './productEditorModel';
import { useI18n } from '../i18n';

export default function SupplyOrder({
  rows,
  inherited,
  editDefault,
  change,
  repeat,
}: {
  rows: Binding[];
  inherited: boolean;
  editDefault: () => void;
  change: (ordered: Binding[], removed?: Binding) => void;
  repeat: (b: Binding) => boolean;
}) {
  const { t } = useI18n();
  const [qty, setQty] = useState('1'),
    [drag, setDrag] = useState<string>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const lifted = rows.find((b) => b._key === drag);
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= rows.length || from === to) return;
    const next = rows.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  const stock = (b: Binding) => Number(b.upstreamStock || 0);
  const valid = Number.isSafeInteger(+qty) && +qty > 0;
  const chosen = rows.find((b) => stock(b) >= +qty);
  const name = (b: Binding) => b.upstreamName || b.displayName;
  const info = (b: Binding, i: number) => (
    <>
      <span className="scRank" data-main={i === 0}>
        {i ? t('备用') + ' ' + i : t('主货源')}
      </span>
      <span className="scKind">
        {b.localGroupId ? <KeyRound size={17} /> : <Cloud size={18} />}
      </span>
      <div className="scRouteName">
        <b title={name(b)}>{name(b)}</b>
        <small>
          {t(b.localGroupId ? '本地卡券组' : '上游商品')} · #
          {b.localGroupId || b.upstreamProductRef}
        </small>
      </div>
      <div className="scRouteValue">
        <b>{b.localGroupId || b.costPriceUsdt == null ? '—' : b.costPriceUsdt + ' USDT'}</b>
        <small>{t('采购成本')}</small>
      </div>
      <div className="scRouteValue">
        <b>{repeat(b) ? t('不限') : stock(b) || t('缺货')}</b>
        <small>{t('库存')}</small>
      </div>
    </>
  );
  return (
    <section className="scOrder">
      <div className="scOrderHead">
        <strong>{t('供货顺序')}</strong>
        <span>{t('单笔订单由一个货源发货，库存不足自动顺延')}</span>
      </div>
      {inherited && (
        <div className="scInherited">
          {t('当前沿用商品默认货源。新增后，本规格仅使用自己的货源。')}
          <button className="scText" onClick={editDefault}>
            {t('编辑默认货源')}
          </button>
        </div>
      )}
      {!rows.length ? (
        <div className="scHint">{t('从下方货源库添加主货源，后续添加的货源将依次作为备用。')}</div>
      ) : (
        <>
          <div className="scChain">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={({ active }) => setDrag(String(active.id))}
              onDragCancel={() => setDrag(undefined)}
              onDragEnd={({ active, over }) => {
                setDrag(undefined);
                move(
                  rows.findIndex((b) => b._key === active.id),
                  rows.findIndex((b) => b._key === over?.id),
                );
              }}
            >
              <SortableContext
                items={rows.map((b) => b._key)}
                strategy={verticalListSortingStrategy}
              >
                {rows.map((b, i) => (
                  <SupplyRow key={b._key} row={b} sortable={!inherited && rows.length > 1}>
                    {info(b, i)}
                    {!inherited && (
                      <div className="scOrderActions">
                        <button
                          type="button"
                          title={t('上移')}
                          disabled={!i}
                          onClick={() => move(i, i - 1)}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          title={t('下移')}
                          disabled={i === rows.length - 1}
                          onClick={() => move(i, i + 1)}
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          type="button"
                          title={t('移除货源')}
                          onClick={() =>
                            change(
                              rows.filter((x) => x !== b),
                              b,
                            )
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </SupplyRow>
                ))}
              </SortableContext>
              <DragOverlay zIndex={1200}>
                {lifted ? (
                  <div className="pe-route scLifted">{info(lifted, rows.indexOf(lifted))}</div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
          <div className="scTrial">
            <b>{t('试算')}</b>
            {t('购买')}
            <input
              type="number"
              min={1}
              step={1}
              aria-label={t('试算购买件数')}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
            {t('件')}
            <ChevronRight size={14} />
            <strong role="status">
              {!valid
                ? t('请输入正整数')
                : chosen
                  ? name(chosen) + ' · ' + t('发货')
                  : t('库存不足')}
            </strong>
            <span>
              {rows.some(repeat)
                ? t('含固定内容，可重复发放')
                : t('单笔最多') + ' ' + Math.max(...rows.map(stock)) + ' ' + t('件')}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
