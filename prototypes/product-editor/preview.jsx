import {
  useState as state,
  useEffect as effect,
  useRef as ref,
  useLayoutEffect,
  createContext,
  useContext,
} from 'react';
import { createRoot } from 'react-dom/client';
import { micromark } from 'micromark';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import {
  Box,
  Package,
  Plus,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Check,
  CheckCircle2,
  Circle,
  ImagePlus,
  Image as ImageIcon,
  Images,
  Upload,
  GripVertical,
  Type,
  Trash2,
  X,
  Smartphone,
  Maximize2,
  Truck,
  Eye,
  Settings2,
  Flame,
  Diamond,
  Sparkles,
  Link2,
  FileText,
  Layers3,
  ShieldCheck,
  RotateCcw,
  Search,
  Tag,
  Cloud,
  KeyRound,
  CalendarDays,
  BookOpen,
  Gift,
  House,
  CreditCard,
  ClipboardCheck,
  MousePointerClick,
  Bookmark,
  Heart,
  Video,
  Save,
  Pencil,
  Warehouse,
  Bold,
  Italic,
  Heading2,
  List,
  Undo2,
  MoveRight,
  Info,
  Blocks,
  Store,
  Ellipsis,
  PenLine,
  BookOpenText,
  ShoppingBag,
  Link,
  SquarePen,
  CornerDownLeft,
  Copy,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';

const context = createContext();
const use = () => useContext(context);
const pics = [
  '云雾银 · 主图',
  '日光下的耳机',
  '耳罩细节',
  '收纳展示',
  '曜石黑',
  '燕麦金',
  'Air 入耳耳机',
  '织物收纳盒',
  '随行蓝牙音箱',
];
const goods = [
  { id: 7, name: 'Sona 耳机便携收纳盒', price: 89 },
  { id: 6, name: 'Sona Air 真无线蓝牙耳机', price: 399 },
  { id: 8, name: 'Sona Go 便携蓝牙音箱', price: 269 },
  { id: 4, name: 'Sona Pro 头戴耳机 · 曜石黑', price: 1199 },
  { id: 5, name: 'Sona Lite 头戴耳机 · 燕麦金', price: 699 },
  { id: 0, name: 'Sona H1 头戴式降噪耳机', price: 899 },
];
const articles = [
  '如何选购适合自己的降噪耳机',
  '蓝牙耳机配对与使用指南',
  '耳机清洁与日常保养',
  '新品故事 · 声音的温度',
  '售后服务与保修说明',
];
const tags = [
  ['精品', Diamond, '#8052dc'],
  ['新品', Sparkles, '#079977'],
  ['热销', Flame, '#ee622c'],
];
const kinds = [
  ['普通商品', Box, '快递、配送或自提'],
  ['虚拟商品', Cloud, '链接、附件或上游货源'],
  ['卡密商品', KeyRound, '本地卡券或上游发卡'],
  ['付费内容', BookOpen, '购买后查看或下载'],
  ['预约到店', CalendarDays, '到店体验服务'],
  ['上门服务', House, '预约上门时段'],
  ['实体礼品卡', Gift, '配送实体卡片'],
  ['电子礼品卡', CreditCard, '在线领取卡号与卡密'],
];
const tabs = [
  ['商品信息', Package],
  ['价格与库存', Layers3],
  ['商品详情', FileText],
  ['服务说明', ShieldCheck],
  ['推荐与关联', Link2],
  ['销售设置', Settings2],
];
let seq = 0;
const text = (value = '', md = false) => ({ id: ++seq, value, md });
const picture = (pic) => ({ id: ++seq, pic });
const empty = () => ({
  name: '',
  category: '',
  brand: '',
  images: [],
  price: '',
  stock: '',
  market: '',
  cost: '',
  brief: '',
  tags: [],
  related: [],
  articles: [],
  on: true,
  kind: 0,
  blocks: [text()],
  sales: '',
  sale: '现货销售',
  shipping: ['快递发货'],
  fee: '包邮',
  channel: '全渠道',
  returnable: true,
  cod: true,
  variants: [],
  services: [],
});
const sample = () => ({
  ...empty(),
  name: 'Sona H1 头戴式无线降噪耳机 · 云雾银',
  brand: 'Sona',
  category: '数码影音 / 耳机',
  images: [0, 1, 2, 3],
  price: '899.00',
  stock: '128',
  market: '1099.00',
  cost: '528.00',
  brief: '沉浸式主动降噪，长达 60 小时续航',
  tags: [1, 2],
  related: [7, 6],
  articles: [0],
  sales: '326',
  blocks: [
    text('把喧嚣留在外面。\n\n从清晨的地铁到午后的咖啡馆，戴上 Sona H1，随时回到自己的音乐空间。'),
    picture(1),
    text(
      '## 轻盈贴合，久戴舒适\n\n柔软的**记忆海绵耳垫**，贴合耳廓轮廓。\n\n- 轻量铝合金机身\n- 60 小时长续航\n- 支持双设备连接',
      true,
    ),
    picture(2),
  ],
});
const toggle = (a, x) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]);
function move(list, i, j) {
  let next = [...list];
  next.splice(j, 0, ...next.splice(i, 1));
  return next;
}
function Photo({ id, cls = '' }) {
  return typeof id === 'string' ? (
    <img className={'photo ' + cls} alt="本地图片" src={id} />
  ) : (
    <span
      className={'photo ' + cls}
      role="img"
      aria-label={pics[id]}
      style={{ backgroundPosition: (id % 3) * 50 + '% ' + Math.floor(id / 3) * 50 + '%' }}
    />
  );
}
function Btn({ icon: I, label, onClick, cls = '', children, ...rest }) {
  return (
    <button
      type="button"
      className={'btn ' + cls}
      title={label}
      aria-label={label}
      onClick={onClick}
      {...rest}
    >
      {I && <I size={16} />}
      {children}
    </button>
  );
}
function Switch({ value, change, label }) {
  return (
    <button
      type="button"
      className={'switch ' + (value ? 'yes' : '')}
      role="switch"
      aria-label={label}
      aria-checked={value}
      onClick={() => change(!value)}
    >
      <i />
    </button>
  );
}
function Segment({ list, value, change }) {
  return (
    <div className="segment">
      {list.map((x, i) => (
        <button key={i} aria-pressed={value === i} onClick={() => change(i)}>
          {x}
        </button>
      ))}
    </div>
  );
}
function Panel({ title, icon: I, children, extra, id, cls = '' }) {
  return (
    <section className={'panel ' + cls} id={id}>
      <div className="paneltop">
        <h2>
          <I size={19} />
          {title}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  );
}
function Field({
  k,
  label,
  required,
  options,
  prefix,
  suffix,
  max,
  placeholder,
  numeric,
  wide,
  disabled,
  children,
}) {
  const { v, patch, invalid } = use(),
    props = {
      value: v[k] ?? '',
      onChange: (e) => patch({ [k]: e.target.value }),
      disabled,
      'aria-label': label,
    };
  return (
    <label
      className={'field ' + (wide ? 'wide ' : '') + (invalid.includes(k) ? 'bad' : '')}
      id={'f-' + k}
    >
      <span>
        {label}
        {required && <b> *</b>}
      </span>
      {children || (
        <div className="control">
          {prefix}
          {options ? (
            <>
              <select {...props}>
                <option disabled value="">
                  请选择{label}
                </option>
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </>
          ) : (
            <input
              {...props}
              type={numeric ? 'number' : 'text'}
              placeholder={placeholder || '请输入' + label}
              min={numeric ? 0 : undefined}
              maxLength={max}
            />
          )}
          {max && (
            <small>
              {v[k]?.length || 0} / {max}
            </small>
          )}
          {suffix}
        </div>
      )}
    </label>
  );
}
function Fold({ title, children, open }) {
  return (
    <details open={open}>
      <summary>
        {title}
        <ChevronDown size={16} />
      </summary>
      <div className="grid">{children}</div>
    </details>
  );
}
function upload(files, done, limit = 9) {
  const list = Array.from(files)
    .filter((f) => /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type))
    .slice(0, limit);
  if (!list.length) return;
  Promise.all(
    list.map(
      (f) =>
        new Promise((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.readAsDataURL(f);
        }),
    ),
  ).then(done);
}
function Gallery() {
  const { v, patch, open, invalid, setSlide, slide, addFiles } = use(),
    imgs = v.images,
    [drag, setDrag] = state(false),
    input = ref();
  const apply = (arr) => {
    patch({ images: arr });
    setSlide(0);
  };
  function add(next) {
    apply([...new Set([...imgs, ...next])].slice(0, 9));
  }
  const local = (files) =>
    upload(
      files,
      (arr) => {
        addFiles(arr);
        add(arr);
      },
      9 - imgs.length,
    );
  return (
    <div
      id="f-images"
      className={'gallery ' + (invalid.includes('images') ? 'bad' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        local(e.dataTransfer.files);
      }}
    >
      <div className="line">
        <span>
          商品图片<b> *</b> <small>{imgs.length} / 9</small>
        </span>
        <Btn
          cls="link"
          icon={Images}
          disabled={imgs.length >= 9}
          onClick={() => open({ mode: 'images', limit: 9 - imgs.length, exclude: imgs, done: add })}
        >
          从素材中心选择
        </Btn>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={(e) => {
          local(e.target.files);
          e.target.value = '';
        }}
      />
      <div className={'strip ' + (drag ? 'drag' : '')}>
        {imgs.map((pic, i) => (
          <div
            key={pic}
            className={'tile ' + (i === slide ? 'viewing' : '')}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('photo', i)}
            onDrop={(e) => {
              if (e.dataTransfer.types.includes('photo'))
                apply(move(imgs, +e.dataTransfer.getData('photo'), i));
            }}
          >
            <button onClick={() => setSlide(i)} aria-label={'查看第 ' + (i + 1) + ' 张图'}>
              <Photo id={pic} />
            </button>
            {!i && <em>主图</em>}
            <button
              className="remove"
              title="移除图片"
              onClick={() => apply(imgs.filter((x) => x !== pic))}
            >
              <X size={13} />
            </button>
            {i > 0 && (
              <button className="make" onClick={() => apply(move(imgs, i, 0))}>
                设为主图
              </button>
            )}
          </div>
        ))}
        {imgs.length < 9 && (
          <button
            className={'drop ' + (!imgs.length ? 'blank' : '')}
            onClick={() => input.current.click()}
          >
            <ImagePlus size={23} />
            {imgs.length ? '上传图片' : '点击上传，或将图片拖到这里'}
          </button>
        )}
      </div>
      <p className="hint">首张为主图，拖动可排序。支持 JPG、PNG、WebP 等格式。</p>
    </div>
  );
}
function Basic() {
  const { v, patch, open, edit } = use(),
    [kind, K] = kinds[v.kind],
    multi = !!v.variants.length;
  return (
    <>
      <Panel
        title="基本信息"
        icon={Package}
        extra={
          <Btn icon={K} cls="type" onClick={() => open({ mode: 'kind' })}>
            {kind}
            {edit ? <Info size={14} /> : <ChevronDown size={14} />}
          </Btn>
        }
      >
        <div className="grid">
          <Field
            wide
            k="name"
            label="商品名称"
            max={200}
            required
            placeholder="填写商品名称，建议包含品牌和核心卖点"
          />
          <Field
            k="category"
            label="商品类目"
            required
            options={[
              '数码影音 / 耳机',
              '数码影音 / 音箱',
              '数码影音 / 配件',
              '生活家居',
              '食品饮料',
              '虚拟服务',
              '电子卡券',
            ]}
          />
          <Field k="brand" label="商品品牌" options={['Sona', 'Pixel', 'NexTrade', '无品牌']} />
        </div>
        <Gallery />
        <Fold title="编码、条码与更多信息">
          <Field k="sn" label="商品编码" placeholder="留空自动生成" />
          <Field k="barcode" label="商品条码" />
          <Field k="unit" label="计量单位" placeholder="件、盒、套" />
          <Field k="sub" label="店铺商品分类" options={['新品专区', '热销专区', '其他']} />
          <Field wide k="video" label="商品视频" placeholder="输入视频地址" />
        </Fold>
      </Panel>
      <PriceSummary />
    </>
  );
}
function Toggle({ k, label }) {
  const { v, patch } = use();
  return (
    <label className="toggle">
      <Switch label={label} value={!!v[k]} change={(a) => patch({ [k]: a })} />
      {label}
    </label>
  );
}
const clean = (html) =>
  DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'b',
      'strong',
      'em',
      'i',
      'br',
      'ul',
      'ol',
      'li',
      'u',
      's',
      'blockquote',
      'pre',
      'code',
      'hr',
      'a',
      'div',
      'span',
      'strike',
    ],
    ALLOWED_ATTR: ['href'],
  });
const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-' });
function htmlOf(block) {
  if (block.html !== undefined) return clean(block.html);
  if (block.md) return clean(micromark(block.value));
  const p = document.createElement('p');
  p.textContent = block.value;
  return '<p>' + p.innerHTML.replace(/\n/g, '<br>') + '</p>';
}
function Content({ b }) {
  return b.pic != null ? (
    <Photo id={b.pic} />
  ) : (
    <div
      className="prose"
      onClick={(e) => e.preventDefault()}
      dangerouslySetInnerHTML={{ __html: htmlOf(b) }}
    />
  );
}
function Order({ i, list, apply, item = '内容' }) {
  return (
    <div className="order">
      <Btn
        cls="icon"
        label={'上移' + item}
        disabled={!i}
        onClick={() => apply(move(list, i, i - 1))}
        icon={ArrowUp}
      />
      <Btn
        cls="icon"
        label={'下移' + item}
        disabled={i === list.length - 1}
        onClick={() => apply(move(list, i, i + 1))}
        icon={ArrowDown}
      />
      <Btn
        cls="icon del"
        label={'移除' + item}
        onClick={() => apply(list.filter((_, n) => n !== i))}
        icon={Trash2}
      />
    </div>
  );
}
function Rich({ b, update }) {
  const editor = ref();
  useLayoutEffect(() => {
    editor.current.innerHTML = htmlOf(b);
  }, []);
  const sync = () => {
    const html = clean(editor.current.innerHTML);
    update({ html, md: true, value: td.turndown(html) });
  };
  return (
    <div className="rich">
      <div>
        {[
          [Heading2, 'formatBlock', 'h2', '标题'],
          [Type, 'formatBlock', 'p', '正文'],
          [Bold, 'bold', null, '加粗'],
          [Italic, 'italic', null, '斜体'],
          [List, 'insertUnorderedList', null, '列表'],
          [Undo2, 'undo', null, '撤销'],
        ].map(([I, cmd, arg, name]) => (
          <Btn
            key={name}
            label={name}
            icon={I}
            cls="icon"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              editor.current.focus();
              document.execCommand(cmd, false, arg);
              sync();
            }}
          />
        ))}
      </div>
      <div
        contentEditable
        suppressContentEditableWarning
        className="prose"
        ref={editor}
        onInput={sync}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        onDrop={(e) => e.preventDefault()}
      />
    </div>
  );
}
function Writing({ b, update }) {
  const area = ref();
  useLayoutEffect(() => {
    area.current.style.height = '0';
    area.current.style.height = Math.max(96, area.current.scrollHeight + 2) + 'px';
  }, [b.value, b.md]);
  return (
    <textarea
      ref={area}
      aria-label="详情文字"
      placeholder={
        b.md
          ? '## 小标题\n用 **加粗** 突出商品卖点，或用 - 添加列表'
          : '写下商品亮点，或从素材中心插入图片…'
      }
      value={b.value}
      onChange={(e) => update({ value: e.target.value, html: undefined })}
    />
  );
}
function Detail() {
  const { v, patch, open, rich, setRich } = use(),
    list = v.blocks;
  function focus(id) {
    const t = document.querySelector('.phone')?.contentWindow;
    const el = t?.document.querySelectorAll('.description-content > *')[
      list.findIndex((b) => b.id === id)
    ];
    if (el) {
      el.setAttribute('data-b', id);
      t.gotoProduct('[data-b="' + id + '"]');
    }
  }
  function apply(next) {
    patch({ blocks: next.length ? next : [text()] });
  }
  function insert(i, items) {
    let next = [...list];
    next.splice(i, 0, ...items);
    apply(next);
  }
  function addText(i) {
    const b = text();
    insert(i, [b]);
    requestAnimationFrame(() =>
      document.querySelector('#b' + b.id + ' textarea,#b' + b.id + ' [contenteditable]')?.focus(),
    );
  }
  function addPics(i, replace = false) {
    open({
      mode: 'images',
      limit: replace ? 1 : 12,
      done: (ids) => {
        const next = [...list],
          blocks = ids.map(picture);
        if (!replace && i === list.length) blocks.push(text());
        next.splice(i, replace ? 1 : 0, ...blocks);
        apply(next);
        requestAnimationFrame(() =>
          document.getElementById('b' + blocks[0].id)?.scrollIntoView({ block: 'nearest' }),
        );
      },
    });
  }
  return (
    <>
      <Panel
        title="商品详情"
        icon={FileText}
        cls="detail"
        extra={<Segment list={['极简', '富文本']} value={+rich} change={(i) => setRich(!!i)} />}
      >
        <Field k="brief" label="一句话卖点" max={120} placeholder="简要说明商品卖点" />
        <div className="editbody" id="f-blocks">
          {list.map((b, i) => {
            const isPic = b.pic != null,
              update = (fields) => apply(list.map((x) => (x === b ? { ...x, ...fields } : x)));
            return (
              <div
                key={b.id}
                id={'b' + b.id}
                className={'block ' + (isPic ? 'picblock' : '')}
                onFocus={() => focus(b.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (e.dataTransfer.types.includes('block'))
                    apply(move(list, +e.dataTransfer.getData('block'), i));
                }}
              >
                <div className="line blocktop">
                  <div className="row">
                    <span
                      className="handle"
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('block', i)}
                      title="拖动调整顺序"
                    >
                      <GripVertical size={16} />
                    </span>
                    {isPic ? '图片' : '文字'}
                    {!rich && !isPic && (
                      <label className="md">
                        <Switch
                          label="Markdown"
                          value={b.md}
                          change={(md) => update({ md, html: undefined })}
                        />{' '}
                        Markdown
                      </label>
                    )}
                  </div>
                  <div className="row">
                    {isPic ? (
                      <Btn cls="link" icon={Images} onClick={() => addPics(i, true)}>
                        更换图片
                      </Btn>
                    ) : (
                      <Btn cls="link" icon={ImagePlus} onClick={() => addPics(i + 1)}>
                        下方插图
                      </Btn>
                    )}
                    <Order i={i} list={list} apply={apply} />
                  </div>
                </div>
                {isPic ? (
                  <Photo id={b.pic} />
                ) : rich ? (
                  <Rich b={b} update={update} />
                ) : (
                  <Writing b={b} update={update} />
                )}
                {i < list.length - 1 && (
                  <div className="between">
                    <Btn icon={Type} cls="tiny" onClick={() => addText(i + 1)}>
                      插入文字
                    </Btn>
                    <Btn icon={ImagePlus} cls="tiny" onClick={() => addPics(i + 1)}>
                      插入图片
                    </Btn>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="addbar">
          <Btn icon={Plus} onClick={() => addText(list.length)}>
            添加文字
          </Btn>
          <Btn icon={Images} cls="light" onClick={() => addPics(list.length)}>
            素材中心插图
          </Btn>
        </div>
      </Panel>
      <Panel
        title="商品参数"
        icon={SlidersHorizontal}
        extra={
          <Btn
            cls="link"
            icon={Plus}
            onClick={() => patch({ params: [...(v.params || []), ['', '']] })}
          >
            添加参数
          </Btn>
        }
      >
        {v.params?.map((pair, i) => (
          <div key={i} className="row param">
            {pair.map((s, j) => (
              <input
                value={s}
                key={j}
                placeholder={j ? '参数值' : '参数名'}
                onChange={(e) =>
                  patch({
                    params: v.params.map((a, n) =>
                      n === i ? a.map((m, k) => (k === j ? e.target.value : m)) : a,
                    ),
                  })
                }
              />
            ))}
            <Btn
              cls="icon"
              icon={X}
              label="移除"
              onClick={() => patch({ params: v.params.filter((x) => x !== pair) })}
            />
          </div>
        ))}
      </Panel>
    </>
  );
}
function Relations() {
  const { v, patch, open } = use();
  return (
    <>
      <Panel title="推荐标签" icon={Sparkles} id="f-tags" extra={<small>可多选</small>}>
        <div className="tagoptions">
          {tags.map(([name, I, color], i) => (
            <button
              key={name}
              aria-pressed={v.tags.includes(i)}
              style={{ '--tag': color }}
              onClick={() => patch({ tags: toggle(v.tags, i) })}
            >
              <span>
                <I size={22} />
              </span>
              {name}
              <i>
                <Check size={13} strokeWidth={3} />
              </i>
            </button>
          ))}
        </div>
        <div className="line sold" id="f-salesCount">
          <span>显示销量</span>
          <div className="control">
            <input
              type="number"
              aria-label="显示销量"
              min="0"
              value={v.sales}
              placeholder="0"
              onChange={(e) => patch({ sales: e.target.value })}
            />{' '}
            件
          </div>
        </div>
      </Panel>
      {['related', 'articles'].map((k, z) => {
        const list = v[k],
          apply = (arr) => patch({ [k]: arr }),
          name = z ? '文章' : '商品';
        const launch = () => open({ mode: k, limit: 10, selected: list, done: apply });
        return (
          <Panel
            key={k}
            cls="relations"
            id={'f-' + k}
            title={
              <>
                关联{name}
                <small>{list.length} / 10</small>
              </>
            }
            icon={z ? BookOpenText : Link2}
            extra={
              <Btn cls="light" icon={Plus} onClick={launch}>
                选择{name}
              </Btn>
            }
          >
            <p className="hint">
              {z
                ? '当前 H5 标准版无文章区块，关联内容仅在此维护。'
                : '右侧用已选商品演示排序。当前商城按类目推荐商品。'}
            </p>
            {!list.length && (
              <button className="empty" onClick={launch}>
                {z ? <BookOpen size={23} /> : <Package size={24} />}选择{name}，在详情页展示
              </button>
            )}
            {list.map((id, i) => {
              const good = goods.find((g) => g.id === id);
              return (
                <div
                  key={id}
                  className="relation"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    if (e.dataTransfer.types.includes(k))
                      apply(move(list, +e.dataTransfer.getData(k), i));
                  }}
                >
                  <span
                    draggable
                    title="拖动调整顺序"
                    className="handle"
                    onDragStart={(e) => e.dataTransfer.setData(k, i)}
                  >
                    <GripVertical size={17} />
                  </span>
                  {z ? (
                    <span className="paper">
                      <FileText size={18} />
                    </span>
                  ) : (
                    <Photo id={id} />
                  )}
                  <div>
                    {z ? articles[id] : good.name}
                    {!z && <small>¥{good.price}.00</small>}
                  </div>
                  <Order i={i} list={list} apply={apply} item={name} />
                </div>
              );
            })}
          </Panel>
        );
      })}
    </>
  );
}
function Choices({ k, items }) {
  const { v, patch } = use();
  return (
    <div className="choices">
      {items.map((x) => (
        <button
          key={x}
          aria-pressed={v[k].includes(x)}
          onClick={() => patch({ [k]: toggle(v[k], x) })}
        >
          {v[k].includes(x) && <Check size={15} />}
          {x}
        </button>
      ))}
    </div>
  );
}
function Sales() {
  const { v } = use();
  return (
    <>
      <Panel title="销售与发布" icon={Store} id="f-sales">
        <div className="grid">
          <Field k="channel" label="销售渠道" options={['全渠道', '仅线上', '仅 POS 线下']} />
          <Field k="sale" label="销售模式" options={['现货销售', '预售模式']} />
          <Toggle k="on" label="商品上架" />
          <Toggle k="ban" label="暂停销售" />
          <Field k="time" label={v.ban ? '定时恢复可售' : '定时禁售'} wide>
            <DateInput />
          </Field>
        </div>
      </Panel>
      <Panel title="配送与售后" icon={Truck} id="f-shipping">
        <div className="grid">
          <Field wide k="ship" label="配送方式">
            <Choices k="shipping" items={['快递发货', '门店自提', '同城配送']} />
          </Field>
          {v.shipping.includes('快递发货') && (
            <>
              <Field k="fee" label="快递运费" options={['包邮', '固定运费', '运费模板']} />
              {v.fee === '固定运费' ? (
                <Field k="feeNum" label="运费金额" numeric prefix="¥" />
              ) : v.fee === '运费模板' ? (
                <Field k="tpl" label="模板" options={['全国统一', '按重量计费']} />
              ) : (
                <div />
              )}
            </>
          )}
          <Field k="weight" label="重量" numeric suffix="kg" />
          <Field k="volume" label="体积" numeric suffix="m³" />
          <Toggle k="returnable" label="支持退货" />
          <Toggle k="cod" label="支持货到付款" />
        </div>
      </Panel>
      <Panel title="更多设置" icon={Settings2}>
        <div className="grid">
          <Field k="supplier" label="供应商" options={['品牌直营', '自营仓库']} />
          <Field k="note" label="内部备注" placeholder="仅后台可见" />
        </div>
        <Fold title="搜索优化">
          <Field k="keywords" label="搜索关键词" />
          <Field k="seoId" label="SEO 标识" />
          <Field k="seoTitle" label="SEO 标题" />
          <Field k="seoDesc" label="SEO 描述" />
        </Fold>
      </Panel>
    </>
  );
}
function DateInput() {
  const { v, patch } = use();
  return (
    <input
      type="datetime-local"
      value={v.time || ''}
      onChange={(e) => patch({ time: e.target.value })}
    />
  );
}

function Dialog({ data }) {
  const { v, edit, patch, open, library, addFiles } = use();
  const { mode, limit, done, exclude = [] } = data,
    [chosen, choose] = state(data.selected || []),
    [q, query] = state(''),
    dialog = ref(),
    input = ref();
  const picsMode = mode === 'images',
    close = () => open(null);
  effect(() => {
    dialog.current.showModal();
    return () => dialog.current?.close();
  }, []);
  const items = picsMode
    ? [...library, ...pics.map((_, i) => i)].map((id, i) => ({
        id,
        name: typeof id === 'number' ? pics[id] : '本地图片 ' + (i + 1),
      }))
    : mode === 'articles'
      ? articles.map((name, id) => ({ id, name }))
      : goods.filter((g) => !edit || g.id !== 0);
  const results = items.filter((x) => x.name.toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <dialog
      className={mode}
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <div className="line heading">
          <h2>
            {
              {
                kind: '商品类型',
                preview: '商品预览',
                images: '素材中心',
                related: '选择关联商品',
                articles: '选择关联文章',
              }[mode]
            }
          </h2>
          <Btn icon={X} label="关闭" cls="icon" onClick={close} />
        </div>
        {mode === 'preview' ? (
          <div className="reader">
            <Phone full service={data.service} sku={data.sku} />
          </div>
        ) : mode === 'kind' ? (
          <>
            <p className="hint">
              {edit
                ? '已保存的商品不能更改类型。切换到新增商品可体验类型选择。'
                : '保存后不可更改商品类型。'}
            </p>
            <div className="grid kinds">
              {kinds.map(([name, I, sub], i) => (
                <button
                  key={i}
                  disabled={edit}
                  aria-pressed={i === v.kind}
                  onClick={() => {
                    patch({ kind: i });
                    close();
                  }}
                >
                  <I size={22} />
                  <div>
                    {name}
                    <small>{sub}</small>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="row search">
              <div className="control">
                <Search size={16} />
                <input
                  placeholder={picsMode ? '搜索素材' : '输入名称搜索'}
                  value={q}
                  onChange={(e) => query(e.target.value)}
                />
              </div>
              {picsMode && (
                <>
                  <Btn cls="light" icon={Upload} onClick={() => input.current.click()}>
                    本地上传
                  </Btn>
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    multiple
                    ref={input}
                    onChange={(e) =>
                      upload(
                        e.target.files,
                        (arr) => {
                          addFiles(arr);
                          query('');
                          choose([...new Set([...chosen, ...arr])].slice(0, limit));
                        },
                        limit,
                      )
                    }
                  />
                </>
              )}
            </div>
            <div className="picker">
              {results.map(({ id, name, price }) => {
                const yes = chosen.includes(id);
                return (
                  <button
                    key={id}
                    aria-pressed={yes}
                    disabled={exclude.includes(id) || (!yes && chosen.length >= limit && limit > 1)}
                    onClick={() => choose(limit === 1 ? [id] : toggle(chosen, id))}
                  >
                    {mode === 'articles' ? <FileText size={18} /> : <Photo id={id} />}
                    <span>
                      {name}
                      {price && <small>¥{price}</small>}
                    </span>
                    <i>
                      {yes ? (
                        chosen.indexOf(id) + 1
                      ) : exclude.includes(id) ? (
                        <Check size={13} />
                      ) : null}
                    </i>
                  </button>
                );
              })}
              {!results.length && <p>没有匹配的结果</p>}
            </div>
            <div className="line bottom">
              {data.clearable ? (
                <Btn
                  cls="link"
                  onClick={() => {
                    done([]);
                    close();
                  }}
                >
                  移除规格图片
                </Btn>
              ) : null}
              <small>
                已选 {chosen.length} / {limit}
              </small>
              <div className="row">
                <Btn onClick={close}>取消</Btn>
                <Btn
                  cls="primary"
                  disabled={picsMode && !chosen.length}
                  onClick={() => {
                    done(chosen);
                    close();
                  }}
                >
                  确认选择
                </Btn>
              </div>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
const pages = [Basic, Prices, Detail, Services, Relations, Sales];
function App() {
  const [drafts, set] = state(() => [
      empty(),
      grouped({
        ...sample(),
        name: 'Sona H1 头戴式无线降噪耳机',
        services: [0, 1, 2],
        params: [
          ['品牌', 'Sona'],
          ['型号', 'H1'],
          ['续航', '60 小时'],
        ],
      }),
    ]),
    [edit, change] = state(1),
    [tab, setTab] = state(0),
    [slide, setSlide] = state(0),
    [modal, open] = state(null),
    [message, say] = state(''),
    [library, files] = state([]),
    [tried, attempt] = state(false),
    [rich, setRich] = state(false),
    [dirty, mark] = state([false, false]),
    timer = ref();
  const v = drafts[edit],
    Page = pages[tab];
  function toast(msg) {
    say(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => say(''), 2700);
  }
  function patch(fields) {
    set((ds) => ds.map((d, i) => (edit === i ? { ...d, ...fields } : d)));
    mark((flags) => flags.map((d, i) => i === edit || d));
  }
  function go(i) {
    setTab(i);
    window.scrollTo(0, 0);
  }
  function jump(k, i) {
    window.scrollTo(0, 0);
    open(null);
    setTab(i);
    requestAnimationFrame(() => {
      const el = document.getElementById('f-' + k) || document.getElementById(k);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const input = el.querySelector(
        'input:not([hidden]):not(:disabled),textarea,select,[contenteditable]',
      );
      input?.focus({ preventScroll: true });
      if (['text', 'number'].includes(input?.type)) input.select();
      el.animate([{ boxShadow: '0 0 0 4px #4874ff36' }, { boxShadow: '0 0 0 4px transparent' }], {
        duration: 980,
      });
    });
  }
  const problem = v.variants.length
    ? matrixError(v.axes) ||
      (!active(v).length
        ? '请启用规格'
        : active(v).some(
              (x) =>
                (!v.ask && !x.ask && (x.price === '' || x.price < 0)) ||
                (!autoStock(v, x) && (!Number.isInteger(+x.stock) || +x.stock < 0)),
            )
          ? '请检查规格售价和库存'
          : '')
    : !v.ask && (v.price === '' || v.price < 0)
      ? '售价'
      : +v.stock < 0 || !Number.isInteger(+v.stock)
        ? '库存'
        : '';
  const missing = [
    !v.name.trim() && ['name', '名称'],
    !v.category && ['category', '类目'],
    !v.images.length && ['images', '图片'],
    problem && ['priceArea', problem, 1],
    +v.limit > 0 && +v.min > +v.limit && ['min', '购买限制', 1],
  ].filter(Boolean);
  function save() {
    attempt(true);
    if (missing.length) {
      jump(missing[0][0], missing[0][2] || 0);
      toast('请先完善' + missing.map((x) => x[1]).join('、'));
      return;
    }
    mark((flags) => flags.map((x, i) => (edit === i ? false : x)));
    attempt(false);
    toast('模拟保存成功，未写入后台。刷新页面将重置示例。');
  }
  function switchMode() {
    change(1 - edit);
    go(0);
    setSlide(0);
    attempt(false);
    setRich(false);
    toast(edit ? '已切换到新增商品，编辑内容已保留' : '已返回示例商品，新增内容已保留');
  }
  return (
    <context.Provider
      value={{
        v,
        edit,
        patch,
        tab,
        go,
        jump,
        slide,
        setSlide,
        toast,
        open,
        library,
        addFiles: (a) => files((old) => [...new Set([...a, ...old])]),
        rich,
        setRich,
        missing,
        invalid: tried ? missing.map((x) => x[0]) : [],
      }}
    >
      <header>
        <div className="bar">
          <div className="brand">
            <span>
              <ShoppingBag size={21} />
            </span>
            <h1>{edit ? '编辑商品' : '新增商品'}</h1>
            <small title="仅用于交互体验，不连接真实后台">预览版</small>
          </div>
          <nav>
            {tabs.map(([x, I], i) => (
              <button key={x} onClick={() => go(i)} aria-current={i === tab ? 'page' : undefined}>
                <I size={17} />
                {x}
              </button>
            ))}
          </nav>
          <div className="actions">
            <Btn icon={edit ? Plus : ArrowLeft} cls="plain" onClick={switchMode}>
              {edit ? '新增商品' : '返回编辑'}
            </Btn>
            <span className="divider" />
            <Toggle k="on" label={v.on ? '上架' : '下架'} />
            <Btn
              cls="icon mobile"
              label="实时预览"
              icon={Eye}
              onClick={() => open({ mode: 'preview' })}
            />
            <Btn cls="primary save" onClick={save}>
              <Check size={16} />
              {edit ? '保存修改' : v.on ? '保存并上架' : '下架保存'}
              {dirty[edit] && <i />}
            </Btn>
          </div>
        </div>
      </header>
      <main>
        <div className="left" key={edit + '-' + tab}>
          <Page />
        </div>
        <Preview />
      </main>
      {modal && <Dialog data={modal} />}
      {message && (
        <div role="status" className="toast">
          <Info size={18} />
          {message}
        </div>
      )}
    </context.Provider>
  );
}
