import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensors,
  useSensor,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useRef, useState, useMemo, useEffect } from 'react';
import { Button } from '@douyinfe/semi-ui';
import {
  Images,
  ArrowUpRight,
  ListOrdered,
  Copy,
  ImagePlus,
  Type,
  ArrowUp,
  ArrowDown,
  Trash2,
  Replace,
  Undo2,
  Redo2,
  Plus,
  GripVertical,
  PanelLeft,
  LayoutGrid,
  GalleryVerticalEnd,
  Focus,
  Minimize2,
} from 'lucide-react';
import { micromark } from 'micromark';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import { useI18n } from '../i18n';
import { apiGet } from '../api';
import GalleryPickerModal from './GalleryPickerModal';
import RichTextEditor from './RichTextEditor';

type Block = { id: number; src?: string; html: string; text?: string; md?: boolean };
let serial = 0;
function picture(src: string): Block {
  const img = document.createElement('img');
  img.setAttribute('src', src);
  return { id: ++serial, src, html: '<p>' + img.outerHTML + '</p>' };
}
function parse(html: string): Block[] {
  const root = document.createElement('template');
  root.innerHTML = html;
  const blocks: Block[] = [];
  for (const node of root.content.childNodes) {
    if (node instanceof Element) {
      const img = node.matches('img')
        ? node
        : node.matches('p') && node.childElementCount === 1 && !node.textContent?.trim()
          ? node.querySelector('img')
          : null;
      const src = img?.getAttribute('src');
      if (src) {
        blocks.push({ ...picture(src), html: node.outerHTML });
        continue;
      }
      blocks.push({ id: ++serial, html: node.outerHTML });
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const el = document.createElement('p');
      el.textContent = node.textContent;
      blocks.push({ id: ++serial, html: el.outerHTML });
    }
  }
  return blocks;
}
const clean = (html: string) =>
  DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea'],
  });
export function previewBlocks(html: string) {
  return parse(clean(html)).map((b) =>
    b.src ? { type: 'pic', pic: b.src } : { type: 'text', html: b.html },
  );
}
function textBlock(text: string, md = false, id = ++serial): Block {
  const el = document.createElement('p');
  el.textContent = text;
  return {
    id,
    text,
    md,
    html: md ? clean(micromark(text)) : text ? el.outerHTML.replace(/\r?\n/g, '<br>') : '',
  };
}
function editable(block: Block) {
  const root = document.createElement('template');
  root.innerHTML = clean(block.html);
  const plain = root.content.querySelectorAll('*:not(p,br)').length === 0;
  if (!plain)
    return {
      ...block,
      md: true,
      text: new TurndownService({ headingStyle: 'atx' }).turndown(clean(block.html)),
    };
  root.content.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return { ...block, text: root.content.textContent || '' };
}
type Props = {
  value: string;
  gallery: string[];
  onChange: (html: string) => void;
  onFocusBlock: (index: number) => void;
};
export default function ProductStory({ value, gallery, onChange, onFocusBlock }: Props) {
  const { t } = useI18n();
  const [blocks, setBlocks] = useState(() => parse(value));
  const [rich, setRich] = useState(false);
  const [picker, open] = useState<{ index: number; replace: boolean }>();
  const [selected, select] = useState(blocks.length ? 0 : -1);
  const [assets, setAssets] = useState(true),
    [hidden, hide] = useState(false),
    [overview, grid] = useState(false),
    [zen, expand] = useState(false);
  const [gap, setGap] = useState(-1);
  const photos = blocks.filter((b) => b.src).length;
  const chars = useMemo(
    () =>
      blocks.reduce(
        (n, b) =>
          n +
          (b.src
            ? 0
            : (
                b.text ??
                new DOMParser().parseFromString(b.html, 'text/html').body.textContent ??
                ''
              ).length),
        0,
      ),
    [blocks],
  );
  useEffect(() => {
    if (!zen) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        expand(false);
      }
    };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [zen]);
  function mode(next: boolean) {
    if (rich === next) return;
    if (rich) {
      setBlocks(parse(value));
      setPast([]);
      setFuture([]);
      select(-1);
    }
    grid(false);
    setRich(next);
    setGap(-1);
  }
  const [past, setPast] = useState<Block[][]>([]),
    [future, setFuture] = useState<Block[][]>([]);
  const canvas = useRef<HTMLDivElement>(null),
    drag = useRef<number | string | null>(null);
  const [slot, setSlot] = useState(-1);
  const [menu, setMenu] = useState(-1);
  function startDrag(e: React.DragEvent, source: number | string) {
    drag.current = source;
    e.dataTransfer.effectAllowed = typeof source === 'number' ? 'move' : 'copy';
    e.dataTransfer.setData('application/x-story', 'internal');
    setGap(-1);
    setMenu(-1);
  }
  function clearDrag() {
    drag.current = null;
    setSlot(-1);
  }
  function destination(e: React.DragEvent) {
    const node = (e.target as HTMLElement).closest('article');
    if (!node || node.parentElement !== canvas.current) return blocks.length;
    const i = Number(node.dataset.index);
    const rect = node.getBoundingClientRect();
    const after = overview
      ? e.clientX > rect.left + rect.width / 2
      : e.clientY > rect.top + rect.height / 2;
    return i + Number(after);
  }
  const lastTyped = useRef({ id: 0, time: 0 });
  function show(next: Block[], index: number) {
    setMenu(-1);
    setGap(-1);
    setBlocks(next);
    select(index);
    onChange(next.map((b) => b.html).join(''));
  }
  function change(next: Block[], index: number, typing = false) {
    const id = next[index]?.id;
    if (!typing || id !== lastTyped.current.id || Date.now() - lastTyped.current.time > 900)
      setPast((p) => [...p.slice(-39), blocks]);
    lastTyped.current = { id: typing ? id : 0, time: Date.now() };
    setFuture([]);
    show(next, index);
  }
  function restore(back: boolean) {
    const list = back ? past : future;
    if (!list.length) return;
    (back ? setPast : setFuture)(list.slice(0, -1));
    (back ? setFuture : setPast)((p) => [...p, blocks]);
    lastTyped.current.id = 0;
    show(list[list.length - 1], -1);
  }
  function focus(index: number) {
    select(index);
    setGap(-1);
    onFocusBlock(index);
    requestAnimationFrame(() => {
      const el = canvas.current?.children[index] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'nearest' });
      el?.querySelector('textarea')?.focus({ preventScroll: true });
    });
  }
  function insert(items: Block[], index = blocks.length, replace = false) {
    if (!items.length) return;
    grid(false);
    const next = [...blocks];
    next.splice(index, replace ? 1 : 0, ...items);
    change(next, index);
    focus(index);
  }
  function move(i: number, to: number) {
    if (i < 0 || to < 0 || to >= blocks.length || i === to) return;
    const next = [...blocks];
    next.splice(to, 0, ...next.splice(i, 1));
    change(next, to);
    focus(to);
  }
  return (
    <div
      className={'pw-story' + (zen ? ' pw-focus' : '')}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        clearDrag();
      }}
      onDragEnd={clearDrag}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setMenu(-1);
          setGap(-1);
        }
      }}
    >
      <div className="pw-story-mode">
        <small>
          {photos} {t('张图片')}
          {chars ? ' · ' + chars + ' ' + t('字') : ''}
        </small>
        <div>
          {['极简', '富文本'].map((m, i) => (
            <button type="button" key={m} aria-pressed={rich === !!i} onClick={() => mode(!!i)}>
              {t(m)}
            </button>
          ))}
        </div>
      </div>
      <div className="pw-tools">
        {!rich && (
          <>
            <Button
              theme="borderless"
              aria-label={t(hidden ? '展开侧栏' : '收起侧栏')}
              aria-pressed={!hidden}
              icon={<PanelLeft size={16} />}
              onClick={() => hide(!hidden)}
            />
            <i aria-hidden />{' '}
            <Button
              theme="light"
              icon={<Images size={15} />}
              onClick={() => open({ index: blocks.length, replace: false })}
            >
              {t('素材中心')}
            </Button>
            <i aria-hidden />{' '}
            <Button
              aria-pressed={overview}
              theme="borderless"
              icon={overview ? <GalleryVerticalEnd size={15} /> : <LayoutGrid size={15} />}
              onClick={() => {
                grid(!overview);
                if (overview && selected >= 0) focus(selected);
              }}
            >
              {t(overview ? '连续预览' : '缩略排序')}
            </Button>
            <Button
              theme="borderless"
              aria-label={t('添加文字')}
              icon={<Type size={15} />}
              onClick={() => insert([textBlock('')])}
            ></Button>
            <Button
              theme="borderless"
              disabled={!past.length}
              className="pw-undo"
              aria-label={t('撤销')}
              icon={<Undo2 size={16} />}
              onClick={() => restore(true)}
            />
            <Button
              theme="borderless"
              disabled={!future.length}
              aria-label={t('重做')}
              icon={<Redo2 size={16} />}
              onClick={() => restore(false)}
            />
            <i aria-hidden />{' '}
          </>
        )}
        <Button
          theme="borderless"
          aria-label={t(zen ? '退出专注模式' : '专注模式')}
          onClick={() => expand(!zen)}
          icon={zen ? <Minimize2 size={16} /> : <Focus size={16} />}
        />
      </div>
      {rich ? (
        <RichTextEditor selectionOnly height={440} value={value} onChange={onChange} />
      ) : (
        <div
          className={
            'pw-studio' + (hidden ? ' pw-no-shelf' : '') + (overview ? ' pw-overview' : '')
          }
        >
          <aside hidden={hidden}>
            <div className="pw-shelf-tabs">
              <button aria-pressed={assets} onClick={() => setAssets(true)}>
                <Images size={14} />
                {t('素材')}
              </button>
              <button aria-pressed={!assets} onClick={() => setAssets(false)}>
                <ListOrdered size={14} />
                {t('顺序')}
              </button>
            </div>
            {!assets && (
              <StoryOrder blocks={blocks} selected={selected} focus={focus} move={move} />
            )}
            {assets && (
              <StoryAssets
                gallery={gallery}
                startDrag={startDrag}
                add={(src) => insert([picture(src)])}
                browse={() => open({ index: blocks.length, replace: false })}
              />
            )}
            {!assets && !blocks.length && <small>{t('添加图片后可拖动排序')}</small>}
          </aside>
          <div
            className="pw-paper"
            ref={canvas}
            onDragOver={(e) => {
              if (drag.current !== null) {
                e.preventDefault();
                setSlot(destination(e));
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(-1);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const source = drag.current,
                at = destination(e);
              clearDrag();
              if (typeof source === 'string') insert([picture(source)], at);
              else if (typeof source === 'number') move(source, at - Number(source < at));
            }}
          >
            {blocks.map((b, i) => (
              <article
                key={b.id}
                data-active={i === selected}
                data-index={i}
                data-slot={slot === i}
                draggable={overview}
                onDragStart={overview ? (e) => startDrag(e, i) : undefined}
                onClick={() => {
                  setMenu(-1);
                  if (!overview) {
                    select(i);
                    onFocusBlock(i);
                    setGap(-1);
                  }
                }}
              >
                {!overview && (
                  <div className="pw-gap" onClick={(e) => e.stopPropagation()}>
                    <button
                      aria-label={t('在此处插入') + ' ' + (i + 1)}
                      onClick={() => {
                        setMenu(-1);
                        setGap(gap === i ? -1 : i);
                      }}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      className="pw-grip"
                      title={t('拖动排序或点击操作')}
                      draggable
                      onDragStart={(e) => startDrag(e, i)}
                      onClick={() => {
                        select(i);
                        setGap(-1);
                        setMenu(menu === i ? -1 : i);
                      }}
                    >
                      <GripVertical size={17} />
                    </button>
                    {menu === i && (
                      <span className="pw-part-menu">
                        <button onClick={() => insert([{ ...b, id: ++serial }], i + 1)}>
                          <Copy size={14} />
                          {t('复制一份')}
                        </button>
                        <button
                          onClick={() => {
                            open({ index: i + 1, replace: false });
                            setMenu(-1);
                          }}
                        >
                          {t('下方插图')}
                        </button>
                        <button onClick={() => insert([textBlock('')], i + 1)}>
                          {t('下方插入文字')}
                        </button>
                      </span>
                    )}
                    {gap === i && (
                      <span>
                        <button
                          onClick={() => {
                            open({ index: i, replace: false });
                            setGap(-1);
                          }}
                        >
                          {t('插入图片')}
                        </button>
                        <button onClick={() => insert([textBlock('')], i)}>{t('插入文字')}</button>
                      </span>
                    )}
                  </div>
                )}
                {overview ? (
                  <button
                    className="pw-thumb"
                    onClick={() => {
                      grid(false);
                      focus(i);
                    }}
                  >
                    {b.src ? (
                      <img src={b.src} alt="" />
                    ) : (
                      <span>
                        {b.text ??
                          new DOMParser().parseFromString(b.html, 'text/html').body.textContent}
                      </span>
                    )}
                    <small>{String(i + 1).padStart(2, '0')}</small>
                  </button>
                ) : b.src ? (
                  <img
                    src={b.src}
                    draggable
                    onDragStart={(e) => startDrag(e, i)}
                    alt={t('详情图片') + ' ' + (i + 1)}
                  />
                ) : b.text === undefined ? (
                  <div
                    className="pw-prose"
                    onClick={(e) => {
                      e.preventDefault();
                      setBlocks(blocks.map((x) => (x === b ? editable(x) : x)));
                      focus(i);
                    }}
                    dangerouslySetInnerHTML={{ __html: clean(b.html) }}
                  />
                ) : (
                  <div className="pw-writing">
                    <label>
                      <input
                        type="checkbox"
                        checked={!!b.md}
                        onChange={() =>
                          change(
                            blocks.map((x) => (x === b ? textBlock(b.text!, !b.md, b.id) : x)),
                            i,
                          )
                        }
                      />{' '}
                      Markdown
                    </label>
                    <textarea
                      rows={Math.max(3, b.text.split('\n').length + 1)}
                      value={b.text}
                      placeholder={t('输入文字，或启用 Markdown')}
                      onChange={(e) =>
                        change(
                          blocks.map((x) => (x === b ? textBlock(e.target.value, b.md, b.id) : x)),
                          i,
                          true,
                        )
                      }
                    />
                  </div>
                )}
                {!overview && (
                  <div className="pw-blocktools" onClick={(e) => e.stopPropagation()}>
                    {b.src && (
                      <button
                        title={t('替换图片')}
                        onClick={() => open({ index: i, replace: true })}
                      >
                        <Replace size={15} />
                        {t('换图')}
                      </button>
                    )}
                    <button disabled={!i} aria-label={t('上移')} onClick={() => move(i, i - 1)}>
                      <ArrowUp size={15} />
                    </button>
                    <button
                      disabled={i === blocks.length - 1}
                      aria-label={t('下移')}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      title={t('移除')}
                      onClick={() =>
                        change(
                          blocks.filter((x) => x !== b),
                          -1,
                        )
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </article>
            ))}
            <button
              className="pw-add"
              data-slot={slot === blocks.length}
              onClick={() => open({ index: blocks.length, replace: false })}
            >
              <ImagePlus size={24} />
              <b>{t(blocks.length ? '添加图片' : '从素材中心选择详情长图')}</b>
              {!blocks.length && <small>{t('支持多选，长图按选择顺序无缝排列')}</small>}
            </button>
          </div>
        </div>
      )}
      {picker && (
        <GalleryPickerModal
          visible
          selectionOnly
          multiple={!picker.replace}
          limit={picker.replace ? 1 : 200}
          onCancel={() => open(undefined)}
          onConfirm={(urls) => {
            insert(urls.map(picture), picker.index, picker.replace);
            open(undefined);
          }}
        />
      )}
    </div>
  );
}

type StoryImage = { picUrl?: string; picThumb?: string; picName?: string };
function StoryAssets({
  gallery,
  startDrag,
  add,
  browse,
}: {
  gallery: string[];
  startDrag: (e: React.DragEvent, src: string) => void;
  add: (src: string) => void;
  browse: () => void;
}) {
  const { t } = useI18n();
  const [images, setImages] = useState<StoryImage[]>([]);
  useEffect(() => {
    let live = true;
    apiGet<{
      galleryPicPage?: { records: StoryImage[] };
      records?: StoryImage[];
      list?: StoryImage[];
    }>('/setting/galleryPic/list', { page: 1, size: 12, sortOrder: 'desc' })
      .then((data) => {
        if (live) setImages(data?.galleryPicPage?.records ?? data?.records ?? data?.list ?? []);
      })
      .catch(() => {
        if (live) setImages([]);
      });
    return () => {
      live = false;
    };
  }, []);
  const tiles = (list: StoryImage[]) => (
    <div className="pw-asset-grid">
      {list.map(({ picUrl, picThumb, picName }, i) => {
        const src = picUrl || picThumb;
        return (
          src && (
            <button
              type="button"
              key={src + i}
              title={t('加入详情') + ' · ' + (picName || i + 1)}
              draggable
              onDragStart={(e) => startDrag(e, src)}
              onClick={() => add(src)}
            >
              <img
                draggable={false}
                loading="lazy"
                src={picThumb || src}
                alt={picName || t('图片') + ' ' + (i + 1)}
              />
              <Plus size={17} />
            </button>
          )
        );
      })}
    </div>
  );
  return (
    <div className="pw-assets">
      <b>
        {t('商品图片')} <span>{gallery.length}</span>
      </b>
      {tiles(gallery.map((picUrl) => ({ picUrl })))}
      <button className="pw-browse" onClick={browse}>
        {t('素材中心')} <ArrowUpRight size={14} />
      </button>
      {tiles(images)}
      <button className="pw-browse" onClick={browse}>
        {t('选择更多素材')}
      </button>
    </div>
  );
}

function StoryOrder({
  blocks,
  selected,
  focus,
  move,
}: {
  blocks: Block[];
  selected: number;
  focus: (i: number) => void;
  move: (from: number, to: number) => void;
}) {
  const [active, setActive] = useState<number>();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const index = blocks.findIndex((b) => b.id === active);
  const { t } = useI18n();
  const content = (b: Block, i: number) => (
    <>
      <GripVertical size={13} />
      {b.src ? <img draggable={false} src={b.src} alt="" /> : <Type size={18} />}
      <span>
        {String(i + 1).padStart(2, '0')}
        <small>{b.src ? t('详情图片') : t('文字')}</small>
      </span>
    </>
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => setActive(Number(active.id))}
      onDragCancel={() => setActive(undefined)}
      onDragEnd={({ active, over }) => {
        setActive(undefined);
        if (over)
          move(
            blocks.findIndex((b) => b.id === active.id),
            blocks.findIndex((b) => b.id === over.id),
          );
      }}
    >
      <SortableContext items={blocks.map((b) => b.id)} strategy={rectSortingStrategy}>
        {blocks.map((b, i) => (
          <StoryRow key={b.id} id={b.id} selected={i === selected} focus={() => focus(i)}>
            {content(b, i)}
          </StoryRow>
        ))}
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {index >= 0 ? (
          <button type="button" className="pw-order-lift">
            {content(blocks[index], index)}
          </button>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
function StoryRow({
  id,
  selected,
  focus,
  children,
}: {
  id: number;
  selected: boolean;
  focus: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id,
    transition: { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' },
  });
  return (
    <button
      type="button"
      ref={setNodeRef}
      className="pw-order-row"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      aria-pressed={selected}
      data-placeholder={isDragging}
      onClick={focus}
    >
      {children}
    </button>
  );
}
