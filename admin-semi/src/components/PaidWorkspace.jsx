import { validPaidLink, attachmentParts } from './paidUnits';
import { useState, useRef, useEffect } from 'react';
import { Check, Smartphone, Search } from 'lucide-react';
import { Modal } from '@douyinfe/semi-ui';
import { ACCEPT_EXTS, formatFileSize } from './DeliveryFilesField';
import RichTextEditor from './RichTextEditor';
import {
  Link2,
  LockKeyhole,
  GripVertical,
  Image as Pic,
  Paperclip,
  Type as Txt,
  SquarePen,
  ChevronRight,
  ChevronDown,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  LockOpen,
  Maximize2,
  X,
  Layers3,
  BookOpen,
  Download,
  RotateCcw,
  FileArchive,
  ScanEye,
  FolderOpen,
} from 'lucide-react';
const specsOf = (v) =>
  v.skuType === 1
    ? [{ key: 'single', skuValue: '默认规格', skuPrice: v.productPrice }]
    : v.skuRows.filter((s) => s.isEnabled);
const allowed = (v, u, s) =>
  v.skuType === 1 || !v.split || u.scope === null || u.scope?.includes(s.key);
const contents = (v, s) => v.units.filter((u) => allowed(v, u, s));
const hasUnit = (u) =>
  u.title.trim() &&
  (u.k === 2
    ? u.file
    : parts(u).some((x) => x.kind || (x.pic ? x.src : x.text.trim())) &&
      parts(u).every((x) =>
        x.kind === 'link' ? validPaidLink(x.url) : x.kind === 'file' ? x.file : !x.pic || x.src,
      ));
const kind = ['正文', '图片', '附件'],
  symbols = [Txt, Pic, Paperclip];
function Badge({ u }) {
  const I = symbols[u.k];
  return (
    <span className={'pico kind' + u.k}>
      {u.k !== 2 && parts(u).some((x) => x.src) ? (
        <img src={parts(u).find((x) => x.src).src} />
      ) : (
        <I size={18} />
      )}
    </span>
  );
}
function useModuleDrag(move) {
  const active = useRef(null);
  useEffect(() => () => active.current?.dispose(), []);
  return (event, from) => {
    if (!event.isPrimary || event.button !== 0 || active.current) return;
    const handle = event.currentTarget;
    const matrix = handle.closest('.pmatrix');
    const rows = [...matrix.querySelectorAll(':scope > .punit')];
    if (rows.length < 2) return;
    event.preventDefault();
    const id = event.pointerId;
    const row = rows[from];
    const bounds = rows.map((el) => el.getBoundingClientRect());
    const height = bounds[from].height;
    const origin = bounds[from].top - matrix.getBoundingClientRect().top;
    const start = event.clientY;
    const grab = start - bounds[from].top;
    let scroll = matrix.parentElement;
    while (
      scroll &&
      !(
        scroll.scrollHeight > scroll.clientHeight &&
        /auto|scroll/.test(getComputedStyle(scroll).overflowY)
      )
    )
      scroll = scroll.parentElement;
    const viewport = scroll || document.scrollingElement;
    let y = start,
      to = from,
      frame,
      timer,
      dragging = false,
      settling = false;
    const translate = (dy) => 'translate3d(0,' + dy + 'px,0)';
    function slot(index) {
      return (
        bounds[index].top - bounds[from].top + (index > from ? bounds[index].height - height : 0)
      );
    }
    function position(index) {
      to = index;
      matrix.style.setProperty('--slot-y', origin + slot(to) + 'px');
      rows.forEach((el, i) => {
        if (i !== from)
          el.style.transform = translate(
            i > from && i <= to ? -height : i < from && i >= to ? height : 0,
          );
      });
    }
    function draw() {
      if (!dragging || settling) return;
      const top = matrix.getBoundingClientRect().top + origin;
      const delta = Math.min(slot(rows.length - 1), Math.max(slot(0), y - grab - top));
      row.style.transform = translate(delta);
      let index = from;
      while (index < rows.length - 1 && delta > (slot(index) + slot(index + 1)) / 2) index++;
      while (index > 0 && delta < (slot(index) + slot(index - 1)) / 2) index--;
      if (index !== to) position(index);
    }
    function tick() {
      const area = scroll?.getBoundingClientRect();
      const edge = Math.min(innerHeight, area?.bottom ?? innerHeight) - y;
      const head = y - Math.max(0, area?.top ?? 0);
      const speed =
        head < 52 ? -Math.min(16, (52 - head) / 3) : edge < 52 ? Math.min(16, (52 - edge) / 3) : 0;
      if (speed) viewport.scrollTop += speed;
      draw();
      frame = requestAnimationFrame(tick);
    }
    function pointer(e) {
      if (e.pointerId !== id || settling) return;
      y = e.clientY;
      if (!dragging && Math.abs(y - start) >= 4) {
        dragging = true;
        matrix.classList.add('sortingModules');
        row.classList.add('movingModule');
        matrix.style.setProperty('--slot-height', height + 'px');
        position(from);
        tick();
      }
    }
    function dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      handle.removeEventListener('pointermove', pointer);
      handle.removeEventListener('pointerup', drop);
      handle.removeEventListener('pointercancel', cancel);
      handle.removeEventListener('lostpointercapture', cancel);
      document.removeEventListener('keydown', escape, true);
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      matrix.classList.remove('sortingModules');
      matrix.style.removeProperty('--slot-height');
      matrix.style.removeProperty('--slot-y');
      row.classList.remove('movingModule', 'settlingModule');
      rows.forEach((el) => el.style.removeProperty('transform'));
      active.current = null;
    }
    function end(commit) {
      if (settling) return;
      if (!dragging) return dispose();
      cancelAnimationFrame(frame);
      if (commit) draw();
      else position(from);
      settling = true;
      row.classList.add('settlingModule');
      row.style.transform = translate(slot(to));
      timer = setTimeout(
        () => {
          dispose();
          if (to !== from) move(from, to);
        },
        matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 190,
      );
    }
    function escape(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        end(false);
      }
    }
    function cancel() {
      end(false);
    }
    function drop(e) {
      if (e.pointerId === id) {
        y = e.clientY;
        end(true);
      }
    }
    handle.setPointerCapture(id);
    handle.addEventListener('pointermove', pointer);
    handle.addEventListener('pointerup', drop);
    handle.addEventListener('pointercancel', cancel);
    handle.addEventListener('lostpointercapture', cancel);
    document.addEventListener('keydown', escape, true);
    active.current = { dispose };
  };
}

export function Paid({ v, patch, picked, choose, activate, buy, focusUnit }) {
  const specs = specsOf(v),
    units = v.units,
    multi = v.skuType === 2,
    split = multi && v.split;
  const [draft, track] = useState(null),
    opened = draft?.id,
    [undo, remember] = useState(null),
    [selected, select] = useState(null);
  const anchor = units.findIndex((u) => u.id === selected);
  const startDrag = useModuleDrag(move);
  const update = (id, o) => patch({ units: units.map((u) => (u.id === id ? { ...u, ...o } : u)) });
  function move(i, j) {
    if (j < 0 || j >= units.length || i === j) return;
    const a = [...live.current];
    a.splice(j, 0, ...a.splice(i, 1));
    patch({ units: a });
  }
  function toggle(u, s) {
    const keys = specs.filter((a) => allowed(v, u, a) !== (a.key === s.key)).map((a) => a.key);
    update(u.id, { scope: keys.length === specs.length ? null : keys });
    choose(s.key);
  }
  const live = useRef(units);
  live.current = units;
  const finish = () => {
    track(null);
    focusUnit(0);
  };
  function edit(u, fresh = false) {
    if (opened === u.id) {
      finish();
      return;
    }
    track({ id: u.id, original: fresh ? null : u, previous: selected });
    select(u.id);
    const spec =
      specs.find((s) => s.key === picked && allowed(v, u, s)) ||
      specs.find((s) => allowed(v, u, s));
    if (spec) choose(spec.key);
    buy(true);
    focusUnit(u.id);
  }
  function addModule() {
    const u = {
      id: Date.now(),
      k: 0,
      title: '',
      body: '',
      scope: split ? [specs.find((s) => s.key === picked)?.key || specs[0].key] : null,
    };
    const next = [...units];
    next.splice(anchor < 0 ? next.length : anchor + 1, 0, u);
    patch({ units: next });
    edit(u, true);
  }
  function cancel() {
    select(draft.previous);
    patch({
      units: draft.original
        ? units.map((x) => (x.id === opened ? draft.original : x))
        : units.filter((x) => x.id !== opened),
    });
    finish();
  }
  if (!specs.length) return <button onClick={() => activate('price')}>请先启用规格</button>;
  return (
    <div className="pcx">
      <div className="pline intro">
        <span>付款后，买家只能查看所购规格包含的内容。</span>
        <button onClick={() => activate('price')}>
          管理规格 <ChevronRight size={14} />
        </button>
      </div>
      {multi && (
        <div className="pmode">
          {['所有规格共用', '按规格分配'].map((name, i) => {
            const I = i ? Layers3 : FolderOpen;
            return (
              <button
                key={i}
                aria-pressed={split === !!i}
                onClick={() => {
                  if (!i && split && units.some((u) => u.scope !== null)) {
                    Modal.confirm({
                      title: '所有规格都将解锁全部内容',
                      content: '原来的勾选会保留，切回按规格分配即可恢复。',
                      okText: '切换为共用',
                      cancelText: '取消',
                      onOk: () => patch({ split: false }),
                    });
                  } else patch({ split: !!i });
                }}
              >
                <I size={21} />
                <span>
                  <b>{name}</b>
                  <small>{i ? '为不同版本勾选可解锁的内容' : '只编辑一次，所有版本都能看'}</small>
                </span>
                <i>{split === !!i && <Check size={12} />}</i>
              </button>
            );
          })}
        </div>
      )}
      <div className="pline pttl">
        <b>
          内容清单 <em>{units.length}</em>
        </b>
        {anchor >= 0 && !opened && (
          <button type="button" onClick={() => select(null)}>
            <X size={13} />
            取消选中
          </button>
        )}
        {undo ? (
          <button
            onClick={() => {
              const a = [...units];
              a.splice(undo.i, 0, undo.u);
              patch({ units: a });
              remember(null);
            }}
          >
            <RotateCcw size={14} />
            撤销删除
          </button>
        ) : (
          <span>
            {split ? '点击规格名预览，勾选决定购买后可见范围' : '拖动左侧手柄调整展示顺序'}
          </span>
        )}
      </div>
      <div className="pwrap">
        <div
          className="pmatrix"
          style={{
            '--n': split ? specs.length : 0,
            minWidth: split ? 340 + specs.length * 88 : 300,
          }}
        >
          <div className="prow ph">
            <span>内容名称</span>
            {split &&
              specs.map((s) => (
                <button
                  key={s.key}
                  aria-pressed={picked === s.key}
                  onClick={() => {
                    choose(s.key);
                    buy(true);
                  }}
                >
                  <b>{s.skuValue || '未命名'}</b>
                  <small>
                    ¥{s.skuPrice} · {contents(v, s).length} 项
                  </small>
                </button>
              ))}
            <span>编辑</span>
          </div>
          {units.map((u, i) => (
            <div
              className="punit"
              data-edit={opened === u.id}
              key={u.id}
              data-selected={selected === u.id}
            >
              <div className="prow">
                <div className="pname">
                  <span
                    className="moduleGrip"
                    title="拖动调整模块顺序"
                    onPointerDown={(e) => startDrag(e, i)}
                  >
                    <GripVertical size={16} />
                  </span>
                  <button onClick={() => edit(u)}>
                    <Badge u={u} />
                    <span>
                      <b>{u.title || '未命名' + kind[u.k]}</b>
                      <small>
                        {summary(u)}
                        {!specs.some((s) => allowed(v, u, s)) && <strong> · 未分配</strong>}
                      </small>
                    </span>
                  </button>
                </div>
                {split &&
                  specs.map((s) => (
                    <button
                      className="pcheck"
                      key={s.key}
                      role="checkbox"
                      aria-label={s.skuValue + ' ' + u.title}
                      aria-checked={allowed(v, u, s)}
                      data-pick={picked === s.key}
                      onClick={() => toggle(u, s)}
                    >
                      <i>{allowed(v, u, s) && <Check size={13} strokeWidth={3} />}</i>
                    </button>
                  ))}
                <button
                  aria-expanded={opened === u.id}
                  title={opened === u.id ? '收起编辑' : '编辑内容'}
                  className="pedit"
                  onClick={() => edit(u)}
                >
                  {opened === u.id ? <ChevronDown size={17} /> : <SquarePen size={16} />}
                </button>
              </div>

              {opened === u.id && (
                <InlineUnit
                  u={u}
                  index={i}
                  total={units.length}
                  update={(o) =>
                    patch({ units: live.current.map((x) => (x.id === u.id ? { ...x, ...o } : x)) })
                  }
                  {...{ finish, cancel, move }}
                  next={() => edit(units[i + 1])}
                  remove={() => {
                    select(null);
                    remember({ u, i });
                    patch({ units: units.filter((x) => x !== u) });
                    finish();
                  }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="padd">
        <button type="button" onClick={addModule}>
          <Plus size={16} />
          添加模块
          {anchor >= 0 && anchor < units.length - 1 && <small>插在第 {anchor + 1} 个模块后</small>}
        </button>
      </div>
      {specs.some((s) => !contents(v, s).length) && (
        <p style={{ color: '#d05a20' }}>请为每个在售规格至少勾选一项内容。</p>
      )}
    </div>
  );
}

function InlineUnit({ u, index, total, update, finish, cancel, remove, move, next }) {
  const ref = useRef(null),
    file = useRef(null),
    [err, warn] = useState(''),
    [over, hover] = useState(false),
    [busy, wait] = useState(false),
    [zoom, expand] = useState(false);
  useEffect(() => {
    const form = ref.current?.closest('.pw-screen');
    if (!busy || !form) return;
    form.dataset.paidBusy = '1';
    return () => {
      delete form.dataset.paidBusy;
    };
  }, [busy]);
  const ready = (u.legacy || hasUnit(u)) && !busy,
    letter = u.k === 0 ? '正文' : '图片说明';
  useEffect(() => {
    const el = ref.current;
    const frame = requestAnimationFrame(() => {
      el.closest('.pwrap').scrollLeft = 0;
      const top = el.getBoundingClientRect().top;
      const bottom = el.getBoundingClientRect().bottom;
      if (top < 145 || bottom > innerHeight - 35)
        el.closest('.pw-scroll')?.scrollBy({
          top: top - Math.max(150, (innerHeight - el.offsetHeight) / 2),
          behavior: 'smooth',
        });
      (
        el.querySelector(u.title && u.k === 0 && !parts(u)[0]?.pic ? 'textarea' : '.iwTitle') ||
        el.querySelector('.iwTitle')
      ).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  function load(f) {
    const data = fileData(f, warn);
    if (data) update({ ...data, title: u.title || f.name.replace(/\.[^.]+$/, '') });
  }
  return (
    <div
      ref={ref}
      className="iw"
      onKeyDown={(e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancel();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && ready) finish();
      }}
    >
      <div className="iwPaper">
        <input
          className="iwTitle"
          aria-label="内容标题"
          placeholder="输入标题"
          value={u.title}
          onChange={(e) => update({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing)
              ref.current.querySelector('textarea')?.focus();
          }}
        />
        {u.k === 2 && (
          <div
            className={'iwMedia' + (over ? ' over' : '') + (zoom ? ' zoom' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              hover(false);
              load(e.dataTransfer.files[0]);
            }}
          >
            <input
              hidden
              ref={file}
              type="file"
              accept={ACCEPT_EXTS}
              onChange={(e) => {
                load(e.target.files[0]);
                e.target.value = '';
              }}
            />
            {u.k === 1 && u.image ? (
              <button className="iwPhoto" aria-label="切换完整图片" onClick={() => expand(!zoom)}>
                <img src={u.image} />
                <span>
                  <Maximize2 size={14} />
                  {zoom ? '收起' : '查看全图'}
                </span>
              </button>
            ) : (
              <button className="iwFile" onClick={() => file.current.click()}>
                {u.k === 1 ? <Pic size={26} /> : <FileArchive size={27} />}
                <span>
                  {u.file || '拖入或点击选择' + kind[u.k]}
                  <small>{u.file ? u.size : '保存时上传，最大 200 MB'}</small>
                </span>
              </button>
            )}
            {(u.file || u.image) && (
              <button className="iwReplace" onClick={() => file.current.click()}>
                替换{kind[u.k]}
              </button>
            )}
          </div>
        )}
        {u.k === 2 && u.file && (
          <button
            className="flowConvert"
            onClick={() =>
              update({
                k: 0,
                parts: [
                  {
                    kind: 'file',
                    id: newPart(),
                    file: u.file,
                    size: u.size,
                    fileRef: u.fileRef,
                    pendingFile: u.pendingFile,
                  },
                  { id: newPart(), text: '' },
                ],
                file: undefined,
                size: undefined,
                fileRef: undefined,
                pendingFile: undefined,
              })
            }
          >
            ＋ 继续添加正文、图片、链接或附件
          </button>
        )}
        {u.legacy ? (
          u.legacy.videoUrl ? (
            <video src={u.legacy.videoUrl} controls />
          ) : u.legacy.html ? (
            <RichTextEditor
              value={u.legacy.html}
              height={230}
              onChange={(html) => update({ legacy: { ...u.legacy, html } })}
            />
          ) : (
            <Mixed {...{ u, wait }} update={(data) => update({ ...data, legacy: undefined })} />
          )
        ) : (
          u.k !== 2 && <Mixed {...{ u, update, wait }} />
        )}
        {err && <small role="alert">{err}</small>}
      </div>
      <div className="iwFoot">
        <button title="删除内容" onClick={remove}>
          <Trash2 size={15} />
        </button>
        <button title="上移" disabled={!index} onClick={() => move(index, index - 1)}>
          <ArrowUp size={15} />
        </button>
        <button title="下移" disabled={index === total - 1} onClick={() => move(index, index + 1)}>
          <ArrowDown size={15} />
        </button>
        <small>
          {busy
            ? '正在读取…'
            : !ready
              ? !u.title.trim()
                ? '请填写标题'
                : u.k === 2
                  ? '请添加附件'
                  : '请补全内容'
              : u.k !== 2
                ? summary(u).replace('正文 · ', '')
                : ''}
        </small>
        <button onClick={cancel}>取消</button>
        {index < total - 1 && (
          <button disabled={!ready} onClick={next}>
            下一项
            <ChevronRight size={14} />
          </button>
        )}
        <button className="iwDone" title="Ctrl / ⌘ + Enter" disabled={!ready} onClick={finish}>
          完成
        </button>
      </div>
    </div>
  );
}

function fileData(f, warn) {
  if (!f) return;
  if (!f.size || f.size > 200 * 1024 * 1024) return warn('请选择 200 MB 以内的非空附件');
  if (!ACCEPT_EXTS.split(',').includes('.' + f.name.split('.').pop().toLowerCase()))
    return warn('不支持该附件格式');
  warn('');
  const fileRef = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  return {
    file: f.name,
    size: formatFileSize(f.size),
    fileRef,
    pendingFile: f,
  };
}
const parts = (u) =>
  u.parts ??
  (u.k === 1
    ? [{ id: 'p', pic: true, src: u.image || '', caption: u.body || '' }]
    : u.k === 0
      ? [{ id: 't', text: u.body || '' }]
      : []);
const summary = (u) => {
  if (u.k === 2) return '附件 · ' + (u.size || '待上传');
  const a = parts(u),
    n = a.filter((x) => x.pic).length,
    t = a.filter((x) => x.text?.trim()).length;
  return (
    (n && t ? '图文' : n ? '图片' : t ? '正文' : '资料') +
    ' · ' +
    [
      t && a.reduce((s, x) => s + (x.text || '').length, 0) + ' 字',
      n && n + ' 张图片',
      ...['link', 'file'].map((k, i) => {
        const count = a.filter((x) => x.kind === k).length;
        return count && count + [' 个链接', ' 个附件'][i];
      }),
    ]
      .filter(Boolean)
      .join(' · ')
  );
};
const newPart = () => Date.now() + '-' + Math.random().toString(36).slice(2);
function Mixed({ u, update, wait }) {
  const host = useRef(null),
    input = useRef(null),
    attachments = useRef(null),
    caret = useRef(null),
    target = useRef(null),
    [error, warn] = useState(''),
    [undo, back] = useState(null),
    [loading, setLoading] = useState(false),
    [over, hover] = useState(false);
  const a = parts(u),
    live = useRef(a);
  live.current = a;
  const blank = () => ({ id: newPart(), text: '' });
  const put = (next, extra = {}) => {
    live.current = next;
    update({ parts: next, image: undefined, body: '', legacy: undefined, ...extra });
  };
  const change = (id, obj) => put(live.current.map((x) => (x.id === id ? { ...x, ...obj } : x)));
  const mark = (e, x) => {
    caret.current = { id: x.id, offset: e.currentTarget.selectionStart };
  };
  function focus(id, offset = 0) {
    requestAnimationFrame(() => {
      const el = host.current?.querySelector('[data-text="' + id + '"]');
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(offset, offset);
      caret.current = { id, offset };
      if (
        el.getBoundingClientRect().bottom > innerHeight - 60 ||
        el.getBoundingClientRect().top < 120
      )
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
  function pick(id = null) {
    target.current = id;
    input.current.multiple = !id;
    input.current.click();
  }
  function drop(e, id = null) {
    e.stopPropagation();
    e.preventDefault();
    hover(false);
    if (!id && Array.from(e.dataTransfer.files).every((f) => !f.type.startsWith('image/')))
      return addFiles(e.dataTransfer.files);
    load(e.dataTransfer.files, id);
  }
  async function load(files, id = null) {
    if (loading || !files.length) return;
    const xs = Array.from(files),
      loc = caret.current;
    warn('');
    if (xs.some((f) => !/^image\/(png|jpeg|webp|gif|avif)$/.test(f.type) || f.size > 2000000)) {
      warn('请选择单张不超过 2 MB 的 PNG、JPG、WebP、GIF 或 AVIF 图片');
      return;
    }
    wait(true);
    setLoading(true);
    try {
      const pics = await Promise.all(
        xs.map(
          (f) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = reject;
              reader.onload = () =>
                resolve({ id: newPart(), pic: true, src: reader.result, caption: '' });
              reader.readAsDataURL(f);
            }),
        ),
      );
      if (!host.current) return;
      insert(pics, id, xs[0].name, loc);
    } catch {
      warn('读取图片失败，请重新选择');
    } finally {
      wait(false);
      setLoading(false);
    }
  }
  function insert(entries, id, name, loc = caret.current) {
    warn('');
    const next = [...live.current],
      placeholder = entries[0].pic && next.find((x) => x.pic && !x.src),
      old = id || placeholder?.id;
    let cursor;
    if (old) {
      const i = next.findIndex((x) => x.id === old);
      if (i < 0) return;
      next.splice(
        i,
        1,
        entries[0].pic ? { ...next[i], src: entries[0].src } : entries[0],
        ...entries.slice(1),
      );
      if (!next[i + entries.length]) {
        cursor = blank();
        next.push(cursor);
      }
    } else {
      const i = next.findIndex((x) => typeof x.text === 'string' && x.id === loc?.id);
      cursor = blank();
      if (i >= 0) {
        const t = next[i],
          n = Math.min(t.text.length, loc.offset);
        cursor.text = t.text.slice(n);
        next.splice(i, 1, ...(n ? [{ ...t, text: t.text.slice(0, n) }] : []), ...entries, cursor);
      } else {
        if (next.length && next.at(-1).text === '') next.pop();
        next.push(...entries, cursor);
      }
    }
    put(
      next,
      name && !host.current.closest('.iw').querySelector('.iwTitle').value
        ? { title: name.replace(/\.[^.]+$/, '') }
        : {},
    );
    if (entries[0].kind === 'link') {
      caret.current = { id: cursor.id, offset: 0 };
      requestAnimationFrame(() =>
        host.current?.querySelector('[data-url="' + entries[0].id + '"]')?.focus(),
      );
    } else if (cursor) focus(cursor.id);
  }
  function chooseFiles(id = null) {
    target.current = id;
    attachments.current.multiple = !id;
    attachments.current.click();
  }
  function addFiles(files, id = null) {
    if (!files.length || loading) return;
    const entries = [];
    for (const f of files) {
      const data = fileData(f, warn);
      if (!data) return;
      entries.push({ ...data, id: newPart(), kind: 'file' });
    }
    insert(entries, id, files[0].name);
  }
  function remove(i) {
    const next = [...a];
    back({ x: next.splice(i, 1)[0], i });
    if (!next.length) next.push(blank());
    put(next);
  }
  function move(i, dir) {
    const next = [...a];
    let j = i + dir;
    while (next[j] && next[j].text === '') j += dir;
    if (!next[j]) return;
    next.splice(j, 0, next.splice(i, 1)[0]);
    put(next);
  }
  function writeBelow(i) {
    if (a[i + 1] && typeof a[i + 1].text === 'string') return focus(a[i + 1].id);
    const next = [...a],
      t = blank();
    next.splice(i + 1, 0, t);
    put(next);
    focus(t.id);
  }
  return (
    <div
      ref={host}
      className={'pageFlow' + (over ? ' dropping' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        hover(true);
      }}
      onDragLeave={() => hover(false)}
      onDrop={(e) => drop(e)}
    >
      <input
        hidden
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={(e) => {
          load(e.target.files, target.current);
          e.target.value = '';
        }}
      />
      <input
        hidden
        ref={attachments}
        type="file"
        accept={ACCEPT_EXTS}
        onChange={(e) => {
          addFiles(e.target.files, target.current);
          e.target.value = '';
        }}
      />
      {a.map((x, i) =>
        x.kind ? (
          <div className="flowResource" key={x.id}>
            {x.kind === 'link' ? <Link2 size={18} /> : <Paperclip size={18} />}
            <div className="flowFields">
              {x.kind === 'link' ? (
                <>
                  <input
                    aria-label="链接名称"
                    placeholder="链接名称（选填）"
                    value={x.label}
                    onChange={(e) => change(x.id, { label: e.target.value })}
                  />
                  <input
                    type="url"
                    aria-label="链接地址"
                    placeholder="https://…"
                    data-url={x.id}
                    value={x.url}
                    onChange={(e) => change(x.id, { url: e.target.value.trim() })}
                  />
                  {x.url && !validPaidLink(x.url) && (
                    <small role="alert">请输入以 http:// 或 https:// 开头的完整网址</small>
                  )}
                </>
              ) : (
                <>
                  <strong>{x.file}</strong>
                  <small>
                    {x.size} · {x.pendingFile ? '保存时上传' : '已上传'}
                  </small>
                </>
              )}
            </div>
            <div className="flowTools">
              {x.kind === 'file' ? (
                <button onClick={() => chooseFiles(x.id)}>替换</button>
              ) : (
                validPaidLink(x.url) && (
                  <a href={x.url} target="_blank" rel="noopener noreferrer">
                    打开
                  </a>
                )
              )}
              <button title="在下方写正文" onClick={() => writeBelow(i)}>
                <Txt size={15} />
              </button>
              <button
                title="上移此项"
                disabled={!a.slice(0, i).some((b) => b.text !== '')}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                title="下移此项"
                disabled={!a.slice(i + 1).some((b) => b.text !== '')}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={15} />
              </button>
              <button title="移除此项" onClick={() => remove(i)}>
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ) : x.pic ? (
          <div key={x.id} className="flowFigure" onDrop={(e) => drop(e, x.id)}>
            {x.src ? (
              <>
                <img src={x.src} alt={x.caption || '内容配图'} />
                <div className="flowActions">
                  <button title="在图片下方写正文" onClick={() => writeBelow(i)}>
                    <Txt size={15} />
                  </button>
                  <button
                    title="图片上移"
                    disabled={!a.slice(0, i).some((b) => b.kind || b.pic || b.text)}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    title="图片下移"
                    disabled={!a.slice(i + 1).some((b) => b.kind || b.pic || b.text)}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button onClick={() => pick(x.id)}>替换</button>
                  <button title="移除图片" onClick={() => remove(i)}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <input
                  value={x.caption || ''}
                  aria-label="图片说明"
                  placeholder="添加图片说明"
                  onChange={(e) => change(x.id, { caption: e.target.value })}
                />
              </>
            ) : (
              <button className="flowEmpty" onClick={() => pick(x.id)}>
                <Pic size={20} />
                选择或拖入图片
              </button>
            )}
          </div>
        ) : (
          <textarea
            key={x.id}
            rows={1}
            data-text={x.id}
            aria-label="正文"
            placeholder={
              a.length === 1
                ? '写下买家解锁后可以看到的内容…'
                : i === a.length - 1
                  ? '继续写正文…'
                  : ''
            }
            value={x.text}
            onChange={(e) => {
              change(x.id, { text: e.target.value });
              mark(e, x);
            }}
            onClick={(e) => mark(e, x)}
            onSelect={(e) => mark(e, x)}
            onFocus={(e) => mark(e, x)}
            onKeyUp={(e) => mark(e, x)}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault();
                mark(e, x);
                load(e.clipboardData.files);
              }
            }}
            onDrop={(e) => {
              if (e.dataTransfer.files.length) {
                mark(e, x);
                drop(e);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (
                e.key === 'Backspace' &&
                e.currentTarget.selectionStart === 0 &&
                e.currentTarget.selectionEnd === 0 &&
                i &&
                typeof a[i - 1].text === 'string'
              ) {
                e.preventDefault();
                const p = a[i - 1],
                  next = [...a];
                next.splice(i - 1, 2, { ...p, text: p.text + x.text });
                put(next);
                focus(p.id, p.text.length);
              }
            }}
          />
        ),
      )}
      {(a.at(-1)?.pic || a.at(-1)?.kind) && (
        <button className="flowContinue" onClick={() => writeBelow(a.length - 1)}>
          继续写正文…
        </button>
      )}
      <div className="flowBar">
        <button
          title="在光标处插入图片，也可以粘贴或拖入"
          disabled={loading}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick()}
        >
          <Pic size={15} />
          {loading ? '读取中…' : '插入图片'}
        </button>
        <button
          disabled={loading}
          onClick={() => insert([{ id: newPart(), kind: 'link', label: '', url: '' }])}
        >
          <Link2 size={15} />
          插入链接
        </button>
        <button disabled={loading} onClick={() => chooseFiles()}>
          <Paperclip size={15} />
          添加附件
        </button>
        {undo && (
          <button
            onClick={() => {
              const next = [...a];
              next.splice(undo.i, 0, undo.x);
              put(next);
              back(null);
            }}
          >
            <RotateCcw size={14} />
            撤销移除
          </button>
        )}
        {error && <small role="alert">{error}</small>}
      </div>
    </div>
  );
}

function MixedView({ u }) {
  return (
    <div className="mixView">
      {parts(u)
        .filter((x) => x.kind || x.pic || x.text)
        .map((x) =>
          x.kind === 'link' ? (
            validPaidLink(x.url) && (
              <a
                className="flowRead"
                key={x.id}
                target="_blank"
                rel="noopener noreferrer"
                href={x.url}
              >
                <Link2 size={16} />
                {x.label?.trim() || x.url} ↗
              </a>
            )
          ) : x.kind === 'file' ? (
            <div className="flowRead" key={x.id}>
              <Paperclip size={16} />
              {x.file} · {x.size}
            </div>
          ) : x.pic ? (
            x.src && (
              <figure key={x.id}>
                <img src={x.src} />
                {x.caption && <figcaption>{x.caption}</figcaption>}
              </figure>
            )
          ) : (
            <p key={x.id}>{x.text}</p>
          ),
        )}
    </div>
  );
}

export function PaidBuyer({
  v,
  picked,
  choose,
  paid,
  buy,
  expanded,
  setExpanded,
  active,
  focused,
}) {
  const specs = specsOf(v),
    s = specs.find((x) => x.key === picked) || specs[0],
    items = s ? contents(v, s) : [];
  const [tab, go] = useState(1),
    [read, show] = useState(0);
  useEffect(() => {
    go(active === 'fulfill' ? 1 : 0);
    show(0);
  }, [active]);
  useEffect(() => {
    show(focused || 0);
    if (!focused || !paid) return;
    go(1);
    const id = requestAnimationFrame(() => {
      const el = document.getElementById('iwBuyer' + focused);
      if (el) {
        const box = el.closest('.pview');
        box.scrollTo({
          top:
            box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 54,
          behavior: 'smooth',
        });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [picked, paid, focused, items.map((x) => x.id).join(',')]);
  const intro = new DOMParser().parseFromString(v.productDesc || '', 'text/html').body;
  return (
    <aside className={'pbuy' + (expanded ? ' big' : '')}>
      <div className="pbar">
        <b>
          <Smartphone size={16} />
          买家预览
        </b>
        <div>
          {['未购买', '已购买'].map((l, i) => (
            <button
              key={i}
              aria-pressed={paid === !!i}
              onClick={() => {
                buy(!!i);
                go(1);
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <button title={expanded ? '关闭预览' : '放大预览'} onClick={() => setExpanded(!expanded)}>
          {expanded ? <X size={17} /> : <Maximize2 size={15} />}
        </button>
      </div>
      <div className="pdevice">
        <div className="pview">
          {v.gallery?.[0] && <img className="pw-paid-cover" src={v.gallery[0]} />}
          <div className="psummary">
            <b>
              ¥<strong>{s?.skuPrice ?? '—'}</strong>
            </b>
            <h3>{v.productName}</h3>
            <div>
              {specs.map((x) => (
                <button key={x.key} aria-pressed={s === x} onClick={() => choose(x.key)}>
                  {x.skuValue || '未命名'}
                </button>
              ))}
            </div>
          </div>
          <div className="ptabs">
            {['商品介绍', '付费内容', ...(v.parameters?.length ? ['规格参数'] : [])].map((n, i) => (
              <button key={n} aria-pressed={tab === i} onClick={() => go(i)}>
                {i === 1 && !paid && <LockKeyhole size={13} />}
                {n}
              </button>
            ))}
          </div>
          {tab === 0 ? (
            <div className="pread">
              <h3>商品介绍</h3>
              {intro.textContent}
              {Array.from(intro.querySelectorAll('img')).map((im, i) =>
                /^(https?:|data:image)/.test(im.src) ? <img key={i} src={im.src} /> : null,
              )}
            </div>
          ) : tab === 2 ? (
            <div className="pread">
              {v.parameters.map((p, i) => (
                <div key={i}>
                  {p.attrName}　{p.attrValue}
                </div>
              ))}
            </div>
          ) : !paid ? (
            <div className="plock">
              <i>
                <LockKeyhole size={23} />
              </i>
              <b>购买后解锁 {items.length} 项内容</b>
              <span>
                {s?.skuValue} · {items.filter((u) => u.k !== 2).length} 篇图文，
                {attachmentParts(items).length} 个附件
              </span>
              <button disabled={!items.length} onClick={() => buy(true)}>
                ¥{s?.skuPrice}　模拟购买
              </button>
            </div>
          ) : (
            <div className="plist">
              <div className="pline">
                <b>
                  <LockOpen size={14} />
                  {s?.skuValue}已解锁
                </b>
                <span>共 {items.length} 项</span>
              </div>
              {items.map((u) => (
                <div
                  key={u.id}
                  id={'iwBuyer' + u.id}
                  className={focused === u.id ? 'iwActive' : ''}
                >
                  <button className="plit" onClick={() => show(read === u.id ? 0 : u.id)}>
                    <Badge u={u} />
                    <span>
                      {u.title || '未命名' + kind[u.k]}
                      {u.k === 2 && (
                        <small>
                          {u.file} · {u.size}
                        </small>
                      )}
                    </span>
                    {read === u.id ? (
                      <ChevronDown size={16} />
                    ) : u.k === 2 ? (
                      <Download size={15} />
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                  {read === u.id && (
                    <div className="pread">
                      {u.legacy?.videoUrl ? (
                        <video controls src={u.legacy.videoUrl} />
                      ) : u.legacy?.html ? (
                        new DOMParser().parseFromString(u.legacy.html, 'text/html').body.textContent
                      ) : (
                        u.k !== 2 && <MixedView u={u} />
                      )}
                      {u.k === 2 && (u.pendingFile ? '保存后买家可下载' : '购买后凭订单下载')}
                    </div>
                  )}
                </div>
              ))}
              {!items.length && <p>当前规格尚未分配内容</p>}
            </div>
          )}
        </div>
      </div>
      <div className="pfoot">购买状态仅用于预览</div>
    </aside>
  );
}
