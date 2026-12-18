/**
 * 商品来源共享组件：分类树抽屉 + 按分类/按标签字段。
 * 分类商品-简约等模块的商品设置（ProductsSettingField）与商品分组模块
 * （GroupProductSection）共用同一实现，数据契约 productCategoryId/productTag/productNumber。
 * 原 CategoryPickerDrawer 抽自 PcDecorateEditor（2026-12-18 收敛）。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, InputNumber, SideSheet, Spin } from '@douyinfe/semi-ui';
import { IconChevronDown, IconClose } from '@douyinfe/semi-icons';
import { apiGet } from '../../api';
import { useI18n } from '../../i18n';
import { ChoiceGroup } from '../../pages/decorateEditorH5/shared/ChoiceGroup';

/* ===================== 商品分类选择（右抽屉） ===================== */

/**
 * 分类原始树（GET /product/category/getAllCategory 的树形数据）。
 * 旧的 useCategoryOptions 把这棵树拍平成带「└─」缩进前缀的下拉选项，
 * 层级深时既难找也难看；抽屉选择器直接消费原始树，保留真实层级。
 */
export interface CategoryTreeNode {
  categoryId: number;
  categoryName: string;
  children?: CategoryTreeNode[];
}

let categoryTreeCache: CategoryTreeNode[] | null = null;

export function useCategoryTree() {
  const [tree, setTree] = useState<CategoryTreeNode[]>(categoryTreeCache || []);
  useEffect(() => {
    if (categoryTreeCache) return;
    apiGet<any[]>('/product/category/getAllCategory')
      .then((raw) => {
        const normalize = (nodes: any[]): CategoryTreeNode[] =>
          (Array.isArray(nodes) ? nodes : [])
            .map((n) => ({
              categoryId: Number(n.categoryId),
              categoryName: String(n.categoryName || ''),
              children:
                Array.isArray(n.children) && n.children.length > 0 ? normalize(n.children) : undefined,
            }))
            .filter((n) => n.categoryId > 0);
        categoryTreeCache = normalize(Array.isArray(raw) ? raw : []);
        setTree(categoryTreeCache);
      })
      .catch(() => setTree([]));
  }, []);
  return tree;
}

/** 在树中查分类的完整路径（名称数组，根在前）；找不到返回 null */
export function findCategoryPath(tree: CategoryTreeNode[], id: number, trail: string[] = []): string[] | null {
  for (const node of tree) {
    const path = [...trail, node.categoryName];
    if (node.categoryId === id) return path;
    if (node.children) {
      const found = findCategoryPath(node.children, id, path);
      if (found) return found;
    }
  }
  return null;
}

function flattenCategoryTree(
  tree: CategoryTreeNode[],
  trail: string[] = [],
): Array<{ id: number; name: string; path: string }> {
  const out: Array<{ id: number; name: string; path: string }> = [];
  tree.forEach((node) => {
    const names = [...trail, node.categoryName];
    out.push({ id: node.categoryId, name: node.categoryName, path: names.join(' / ') });
    if (node.children) out.push(...flattenCategoryTree(node.children, names));
  });
  return out;
}

/**
 * 商品分类选择抽屉（右侧滑出）—— 替代「按分类」模式下拍平的 Select 下拉。
 * - 浏览模式：按真实树层级展开/收起，选中行高亮；
 * - 搜索模式：按名称过滤，候选直接显示完整路径，避免同名子分类分不清；
 * - 选择先落在抽屉内部状态，点「确定」才写回模块数据，取消不改数据；
 * - 数据契约不变：仍是单个 productCategoryId。
 */
export function CategoryPickerDrawer({
  visible,
  currentId,
  tree,
  onOk,
  onCancel,
  multiple = false,
  currentIds,
  onOkIds,
}: {
  visible: boolean;
  currentId: number;
  tree: CategoryTreeNode[];
  onOk: (id: number) => void;
  onCancel: () => void;
  /** 多选模式（选子分类/已选分类）：点行切换勾选，确定回写 id 数组 */
  multiple?: boolean;
  currentIds?: number[];
  onOkIds?: (ids: number[]) => void;
}) {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [pickedId, setPickedId] = useState<number>(currentId || 0);
  const [pickedIds, setPickedIds] = useState<number[]>(currentIds || []);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!visible) return;
    setKeyword('');
    setPickedId(currentId || 0);
    setPickedIds(currentIds || []);
    // 默认展开一级分类，并展开当前已选分类的全部祖先，保证打开即能看到已选项
    const next = new Set<number>();
    tree.forEach((n) => {
      if (n.children?.length) next.add(n.categoryId);
    });
    const wanted = new Set([currentId, ...(currentIds || [])].filter(Boolean));
    if (wanted.size) {
      const collectAncestors = (nodes: CategoryTreeNode[], trail: number[]) => {
        for (const node of nodes) {
          if (wanted.has(node.categoryId)) trail.forEach((id) => next.add(id));
          if (node.children) collectAncestors(node.children, [...trail, node.categoryId]);
        }
      };
      collectAncestors(tree, []);
    }
    setExpanded(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const pickedPath = pickedId ? findCategoryPath(tree, pickedId)?.join(' / ') : '';
  const searching = keyword.trim().length > 0;
  const searchResults = searching
    ? flattenCategoryTree(tree).filter((item) => item.name.includes(keyword.trim()))
    : [];

  const isPickedId = (id: number) => (multiple ? pickedIds.includes(id) : pickedId === id);
  const togglePick = (id: number) => {
    if (multiple) {
      setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    } else {
      setPickedId(id);
    }
  };
  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNodes = (nodes: CategoryTreeNode[], depth: number): ReactNode => (
    <>
      {nodes.map((node) => {
        const hasChildren = !!node.children?.length;
        const isOpen = expanded.has(node.categoryId);
        const isPicked = isPickedId(node.categoryId);
        return (
          <div key={node.categoryId}>
            <div
              className={`dec-cat-row${isPicked ? ' is-picked' : ''}`}
              style={{ paddingLeft: 10 + depth * 20 }}
              onClick={() => togglePick(node.categoryId)}
              role="button"
              aria-pressed={isPicked}
            >
              {hasChildren ? (
                <button
                  type="button"
                  className={`dec-cat-row__toggle${isOpen ? ' is-open' : ''}`}
                  aria-label={isOpen ? t('收起') : t('展开')}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpand(node.categoryId);
                  }}
                >
                  <IconChevronDown size="small" />
                </button>
              ) : (
                <span className="dec-cat-row__toggle-placeholder" />
              )}
              <span className="dec-cat-row__name">{node.categoryName}</span>
              {isPicked && <span className="dec-cat-row__check">{t('已选')}</span>}
            </div>
            {hasChildren && isOpen && renderNodes(node.children!, depth + 1)}
          </div>
        );
      })}
    </>
  );

  return (
    <SideSheet
      title={t('选择商品分类')}
      visible={visible}
      onCancel={onCancel}
      placement="right"
      width={560}
      className="dec-cat-sheet"
      footer={
        <div className="dec-cat-sheet__footer">
          <span className="dec-cat-sheet__current" title={pickedPath || undefined}>
            {multiple
              ? (pickedIds.length ? t('已选 {count} 个分类', { count: pickedIds.length }) : t('未选择分类'))
              : (pickedPath || t('未选择分类'))}
          </span>
          {(multiple ? pickedIds.length > 0 : pickedId > 0) && (
            <Button theme="borderless" type="tertiary" onClick={() => { setPickedId(0); setPickedIds([]); }}>
              {t('清除')}
            </Button>
          )}
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" onClick={() => (multiple ? onOkIds?.(pickedIds) : onOk(pickedId))}>
            {t('确定')}
          </Button>
        </div>
      }
    >
      <div className="dec-cat-picker">
        <Input
          value={keyword}
          onChange={setKeyword}
          placeholder={t('搜索分类名称')}
          showClear
          className="dec-cat-picker__search"
        />
        {tree.length === 0 ? (
          <div className="dec-cat-picker__empty">
            <Spin />
          </div>
        ) : searching ? (
          <div className="dec-cat-picker__list">
            {searchResults.length === 0 ? (
              <div className="dec-cat-picker__empty">{t('没有匹配的分类')}</div>
            ) : (
              searchResults.map((item) => (
                <div
                  key={item.id}
                  className={`dec-cat-row${isPickedId(item.id) ? ' is-picked' : ''}`}
                  onClick={() => togglePick(item.id)}
                  role="button"
                  aria-pressed={isPickedId(item.id)}
                >
                  <span className="dec-cat-row__name">{item.path}</span>
                  {isPickedId(item.id) && <span className="dec-cat-row__check">{t('已选')}</span>}
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="dec-cat-picker__list">{renderNodes(tree, 0)}</div>
        )}
      </div>
    </SideSheet>
  );
}


/** 按分类字段：分类树抽屉选单个分类，可选商品数量步进器。 */
export function ProductCategoryField({ value, onChange, categoryOptions, showNumber = true, numberMin, numberMax }: {
  value: Record<string, any>;
  onChange: (patch: Record<string, any>) => void;
  categoryOptions?: Array<{ value: string | number; label: string }>;
  showNumber?: boolean;
  numberMin?: number;
  numberMax?: number;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const tree = useCategoryTree();
  const catId = Number(value.productCategoryId) || 0;
  const pathLabel = catId
    ? findCategoryPath(tree, catId)?.join(' / ') ||
      categoryOptions?.find((o) => Number(o.value) === catId)?.label.replace(/^[\s　]*└─\s*/, '') ||
      value.productCategoryName || ''
    : '';
  return (
    <div className="dec-prod-pick__row">
      <label className="dec-prod-pick__field">
        <span>{t('商品分类')}</span>
        <div className="dec-cat-field" onClick={() => setVisible(true)} role="button" title={pathLabel || undefined}>
          <span className={`dec-cat-field__text${pathLabel ? '' : ' is-placeholder'}`}>{pathLabel || t('选择分类')}</span>
          {catId > 0 && (
            <button type="button" className="dec-cat-field__clear" aria-label={t('清除')}
              onClick={(e) => { e.stopPropagation(); onChange({ productCategoryId: 0, productCategoryName: undefined }); }}>
              <IconClose size="small" />
            </button>
          )}
          <IconChevronDown size="small" className="dec-cat-field__chev" />
        </div>
        {visible && (
          <CategoryPickerDrawer visible currentId={catId} tree={tree}
            onOk={(id) => { onChange({ productCategoryId: id, productCategoryName: findCategoryPath(tree, id)?.join(' / ') }); setVisible(false); }}
            onCancel={() => setVisible(false)} />
        )}
      </label>
      {showNumber && <ProductNumberField value={value} onChange={onChange} numberMin={numberMin} numberMax={numberMax} />}
    </div>
  );
}

export function ProductNumberField({ value, onChange, numberMin, numberMax }: {
  value: Record<string, any>;
  onChange: (patch: Record<string, any>) => void;
  numberMin?: number;
  numberMax?: number;
}) {
  const { t } = useI18n();
  return (
    <label className="dec-prod-pick__field">
      <span>{t('商品数量')}</span>
      <InputNumber value={value.productNumber ?? 10}
        onChange={(v) => onChange({ productNumber: v ?? 10 })}
        min={numberMin ?? 1} max={numberMax} style={{ width: '100%' }} />
    </label>
  );
}

/** 按标签字段：后端只认 best/new/hot（product.is_best/is_new/is_hot）。 */
export function ProductTagField({ value, onChange, showNumber = true, numberMin, numberMax }: {
  value: Record<string, any>;
  onChange: (patch: Record<string, any>) => void;
  showNumber?: boolean;
  numberMin?: number;
  numberMax?: number;
}) {
  const { t } = useI18n();
  return (
    <div className="dec-prod-pick__row">
      <label className="dec-prod-pick__field">
        <span>{t('商品标签')}</span>
        <ChoiceGroup label="商品标签" value={value.productTag || 'best'}
          options={[
            { value: 'best', label: '精品推荐' },
            { value: 'new', label: '上新品' },
            { value: 'hot', label: '热销' },
          ]}
          onChange={(v) => onChange({ productTag: v })} />
      </label>
      {showNumber && <ProductNumberField value={value} onChange={onChange} numberMin={numberMin} numberMax={numberMax} />}
    </div>
  );
}
