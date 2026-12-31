import { useRef, useState } from 'react';
import { Button, Toast } from '@douyinfe/semi-ui';
import {
  Images,
  Upload,
  Type,
  ArrowUp,
  ArrowDown,
  Trash2,
  Replace,
  Undo2,
  Redo2,
  Plus,
  GripVertical,
} from 'lucide-react';
import { micromark } from 'micromark';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import { useI18n } from '../i18n';
import { isDemo } from '../api';
import { uploadGalleryFile } from './galleryUpload';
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
  onUploading: (busy: boolean) => void;
};
export default function ProductStory({ value, gallery, onChange, onUploading }: Props) {
  const { t } = useI18n();
  const [blocks, setBlocks] = useState(() => parse(value));
  const [rich, setRich] = useState(false),
    [busy, setBusy] = useState(false);
  const [picker, open] = useState<{ index: number; replace: boolean }>();
  const [selected, select] = useState(-1);
  const [past, setPast] = useState<Block[][]>([]),
    [future, setFuture] = useState<Block[][]>([]);
  const file = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLDivElement>(null),
    drag = useRef(-1);
  const lastTyped = useRef({ id: 0, time: 0 });
  function show(next: Block[], index: number) {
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
    requestAnimationFrame(() => {
      const el = canvas.current?.children[index] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'nearest' });
      el?.querySelector('textarea')?.focus({ preventScroll: true });
    });
  }
  function insert(items: Block[], index = blocks.length, replace = false) {
    if (!items.length || busy) return;
    const next = [...blocks];
    next.splice(index, replace ? 1 : 0, ...items);
    change(next, index);
    focus(index);
  }
  function move(i: number, to: number) {
    if (i < 0 || to < 0 || to >= blocks.length || i === to || busy) return;
    const next = [...blocks];
    next.splice(to, 0, ...next.splice(i, 1));
    change(next, to);
    focus(to);
  }
  async function upload(files: FileList | null) {
    if (!files?.length || busy) return;
    if (isDemo()) {
      Toast.warning(t('演示模式不支持上传'));
      return;
    }
    const list = Array.from(files)
      .filter((f) => /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (list.length !== files.length) Toast.warning(t('已跳过不支持的文件'));
    setBusy(true);
    onUploading(true);
    const added: Block[] = [];
    try {
      for (const f of list) {
        try {
          const src = await uploadGalleryFile(f, false);
          if (!src) throw new Error();
          added.push(picture(src));
        } catch {
          Toast.error(f.name + ' · ' + t('上传失败'));
        }
      }
      if (added.length) {
        change([...blocks, ...added], blocks.length);
        focus(blocks.length);
      }
    } finally {
      setBusy(false);
      onUploading(false);
    }
  }
  return (
    <div
      className="pw-story"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!rich) void upload(e.dataTransfer.files);
      }}
    >
      <div className="pw-tools">
        {!rich && (
          <>
            <Button
              theme="solid"
              icon={<Images size={15} />}
              disabled={busy}
              onClick={() => open({ index: blocks.length, replace: false })}
            >
              {t('素材中心')}
            </Button>
            <input
              hidden
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              multiple
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = '';
              }}
            />
            <Button icon={<Upload size={15} />} loading={busy} onClick={() => file.current?.click()}>
              {t('上传长图')}
            </Button>
            <Button icon={<Type size={15} />} disabled={busy} onClick={() => insert([textBlock('')])}>
              {t('文字')}
            </Button>
            <Button
              theme="borderless"
              disabled={busy || !past.length}
              aria-label={t('撤销')}
              icon={<Undo2 size={16} />}
              onClick={() => restore(true)}
            />
            <Button
              theme="borderless"
              disabled={busy || !future.length}
              aria-label={t('重做')}
              icon={<Redo2 size={16} />}
              onClick={() => restore(false)}
            />
          </>
        )}
        <Button
          disabled={busy}
          theme="borderless"
          onClick={() => {
            if (rich) {
              setBlocks(parse(value));
              setPast([]);
              setFuture([]);
              select(-1);
            }
            setRich(!rich);
          }}
        >
          {t(rich ? '返回极简编辑' : '切换富文本')}
        </Button>
      </div>
      {rich ? (
        <RichTextEditor height={440} value={value} onChange={onChange} />
      ) : (
        <div className="pw-studio" ref={(el) => el?.toggleAttribute('inert', busy)}>
          <aside>
            <b>
              {t('内容顺序')} · {blocks.length}
            </b>
            {blocks.map((b, i) => (
              <button
                key={b.id}
                draggable
                onDragStart={() => (drag.current = i)}
                onDragEnd={() => (drag.current = -1)}
                onDrop={(e) => {
                  if (drag.current >= 0) {
                    e.stopPropagation();
                    move(drag.current, i);
                  }
                }}
                aria-pressed={i === selected}
                onClick={() => focus(i)}
              >
                <GripVertical size={13} />
                {b.src ? <img src={b.src} alt="" /> : <Type size={18} />}
                <span>{i + 1}</span>
              </button>
            ))}
            {!!gallery.length && (
              <>
                <b>{t('商品主图')}</b>
                {gallery.map((url, i) => (
                  <button key={i} title={t('加入详情')} onClick={() => insert([picture(url)])}>
                    <img src={url} alt="" />
                    <Plus size={14} />
                  </button>
                ))}
              </>
            )}
          </aside>
          <div className="pw-paper" ref={canvas}>
            {blocks.map((b, i) => (
              <article
                key={b.id}
                data-active={i === selected}
                onClick={() => select(i)}
                onDrop={(e) => {
                  if (drag.current >= 0) {
                    e.stopPropagation();
                    move(drag.current, i);
                  }
                }}
              >
                {b.src ? (
                  <img src={b.src} draggable={false} alt={t('详情图片') + ' ' + (i + 1)} />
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
                <div className="pw-blocktools" onClick={(e) => e.stopPropagation()}>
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
                  {b.src && (
                    <button title={t('替换图片')} onClick={() => open({ index: i, replace: true })}>
                      <Replace size={15} />
                    </button>
                  )}
                  <button title={t('下方插图')} onClick={() => open({ index: i + 1, replace: false })}>
                    <Images size={15} />
                  </button>
                  <button title={t('下方插入文字')} onClick={() => insert([textBlock('')], i + 1)}>
                    <Type size={15} />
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
              </article>
            ))}
            <button className="pw-add" onClick={() => open({ index: blocks.length, replace: false })}>
              <Images size={26} />
              <b>{t(blocks.length ? '继续添加图片' : '从素材中心选择详情长图')}</b>
              <small>{t('可多选，也可以拖入本地图片，按文件名自然排序')}</small>
            </button>
          </div>
        </div>
      )}
      {picker && (
        <GalleryPickerModal
          visible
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
