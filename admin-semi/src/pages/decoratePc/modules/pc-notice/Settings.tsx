import { useState, type ReactNode } from 'react';
import { Button, Input, Popconfirm, Switch } from '@douyinfe/semi-ui';
import { IconHandle, IconPlus, IconRefresh } from '@douyinfe/semi-icons';
import DeleteIcon from '../../../../components/DeleteIcon';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useI18n } from '../../../../i18n';
import DecSettingsPanel from '../../../../components/decorate/DecSettingsPanel';
import { ResetSpacingButton, SpacingDiagram } from '../../../../components/decorate/SpacingDiagram';
import { LinkField } from '../../../../components/LinkPicker';
import { ChoiceGroup } from '../../../decorateEditorH5/shared/ChoiceGroup';
import { Section, ColorField, Pixels } from '../../../decorateEditorH5/shared/InspectorFields';
import { SettingRow } from '../../../decorateEditorH5/shared/settingWidgets';
import { defaultFrame, noticeData, noticeItems, spacing, themes, type NoticeItem } from '../../../../../../shared/pc-notice/notice';
import def from './index';

type Data = Record<string, any>;
const templates = [
  { value: 'classic', label: '经典公告' },
  { value: 'simple', label: '简约公告' },
  { value: 'marketing', label: '营销公告' },
] as const;
const modes = [
  { value: 'static', label: '静态' },
  { value: 'vertical', label: '上下轮播' },
  { value: 'horizontal', label: '横向滚动' },
];

function Entry({ index, item, update, remove }: {
  index: number; item: NoticeItem; update: (patch: Partial<NoticeItem>) => void; remove: () => void;
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: index + 1 });
  return (
    <div className="pc-news-entry" ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 2 : 0 }}>
      <header>
        <button type="button" {...attributes} {...listeners} aria-label={t('拖拽排序') + (index + 1)}><IconHandle /></button>
        <span>{t('公告')} {index + 1}</span>
        <Button size="small" type="tertiary" theme="borderless" aria-label={t('删除公告') + (index + 1)} icon={<DeleteIcon />} onClick={remove} />
      </header>
      <Input value={item.text} aria-label={t('公告内容') + (index + 1)} placeholder={t('请输入公告内容')} onChange={text => update({ text })} />
      <LinkField value={typeof item.link === 'string' ? { link: item.link } : item.link}
        placeholder={t('跳转链接（选填）')} onChange={link => update({ link })} />
    </div>
  );
}

export default function NoticeSettings({ data, onChange, iconPicker }: {
  data: Data; onChange: (next: Data) => void; iconPicker: ReactNode;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState('content');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const entries = noticeItems(data);
  const { style, interval, speed, pause, more, showIcon } = noticeData(data);
  const update = (patch: Data) => onChange({ ...data, ...patch });
  const updateList = (noticeList: NoticeItem[]) => update({
    noticeList, text: noticeList.find(row => row.text.trim())?.text ?? '',
  });
  const frame = { data: style, onChange: (patch: Data) => update({ frame: { ...data.frame, ...patch } }) };
  const selected = templates.find(item => item.value === data.template);
  const theme = selected ? themes[selected.value] : { textColor: '#555555', itemBackgroundColor: '#f3f7ff' };
  const mode = data.playMode || 'static';
  const toggle = (field: string, label: string, checked: boolean) => (
    <Switch aria-label={t(label)} checked={checked} onChange={value => update({ [field]: Number(value) })} />
  );

  return (
    <DecSettingsPanel className="pc-module-settings" title={t('公告')}
      tabs={[{ key: 'content', label: '内容' }, { key: 'style', label: '样式' }, { key: 'spacing', label: '边距' }]}
      activeTab={tab} onTabChange={setTab}
      extra={<Popconfirm title={t('恢复系统默认风格？')} content={t('全部公告、链接和样式将恢复默认值')}
        okText={t('重置')} cancelText={t('取消')} onConfirm={() => onChange(def.defaults())}>
        <Button size="small" theme="borderless" icon={<IconRefresh />}>{t('全局重置')}</Button>
      </Popconfirm>}>
      <div className="ad-inspector pc-news-settings">
        <div className="ad-content">
          {tab === 'content' && <>
            <Section title="公告模板">
              <ChoiceGroup tiles label="公告模板" options={[...templates]} value={data.template}
                render={({ value }) => <span className={`pc-news-sample is-${value}`} aria-hidden="true">
                  <i className="nt-notice__icon" /><b /><b />
                </span>}
                onChange={template => update({ template, showIcon: Number(showIcon), frame: { ...style, ...themes[template] } })} />
            </Section>
            <Section title="公告列表" action={<span className="ad-count">{entries.length}</span>}>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
                if (over && active.id !== over.id) updateList(arrayMove(entries, Number(active.id) - 1, Number(over.id) - 1));
              }}>
                <SortableContext items={entries.map((_, i) => i + 1)} strategy={verticalListSortingStrategy}>
                  {entries.map((item, index) => <Entry key={index} index={index} item={item}
                    update={patch => updateList(entries.map((entry, i) => index === i ? { ...entry, ...patch } : entry))}
                    remove={() => updateList(entries.filter((_, i) => index !== i))} />)}
                </SortableContext>
              </DndContext>
              <Button block theme="light" icon={<IconPlus />} onClick={() => updateList([...entries, { text: '' }])}>{t('添加公告')}</Button>
              {entries.length > 1 && mode === 'static' && <p className="ad-hint">{t('静态仅显示首条有效公告。可在样式中开启轮播或滚动。')}</p>}
            </Section>
            <Section title="公告图标" action={toggle('showIcon', '公告图标', showIcon)}>
              {showIcon && iconPicker}
            </Section>
            <Section title="更多按钮" action={toggle('showMore', '更多按钮', Number(data.showMore) === 1)}>
              {Number(data.showMore) === 1 && <>
                <LinkField value={data.moreLink} onChange={moreLink => update({ moreLink })} />
                {!more && <p className="ad-hint">{t('选择跳转链接后显示更多按钮。')}</p>}
              </>}
            </Section>
          </>}
          {tab === 'style' && <>
            <Section title="展示方式">
              <ChoiceGroup label="展示方式" value={mode} options={modes} onChange={playMode => update({ playMode })} />
              {mode === 'vertical' && <>
                <Pixels data={{ interval }} onChange={update} field="interval" label="轮播间隔" min={1} max={30} suffix={t('秒')} />
                {entries.filter(item => item.text.trim()).length < 2 && <p className="ad-hint">{t('至少填写两条公告才会轮播。')}</p>}
              </>}
              {mode === 'horizontal' && <Pixels data={{ speed }} onChange={update} field="speed" label="滚动速度" min={20} max={200} step={5} suffix="px/s" />}
              {mode !== 'static' && <SettingRow label="悬停暂停">{toggle('pauseOnHover', '悬停暂停', pause)}</SettingRow>}
            </Section>
            <Section title="公告文字">
              <ColorField {...frame} field="textColor" label="文字颜色" resetValue={theme.textColor} />
              <Pixels {...frame} field="fontSize" label="文字大小" min={12} max={24} />
              <SettingRow label="文字粗细">
                <ChoiceGroup label="文字粗细" value={style.fontWeight} options={[
                  { value: 400, label: '常规' }, { value: 500, label: '中粗' }, { value: 600, label: '加粗' },
                ]} onChange={fontWeight => frame.onChange({ fontWeight })} />
              </SettingRow>
            </Section>
            <Section title="公告条">
              <ColorField {...frame} field="itemBackgroundColor" label="组件背景" resetValue={theme.itemBackgroundColor} />
              <Pixels {...frame} field="itemHeight" label="组件高度" min={20} max={80} />
              <Pixels {...frame} field="itemRadius" label="组件圆角" max={50} />
              {showIcon && <Pixels {...frame} field="iconSize" label="图标大小" min={12} max={48} />}
            </Section>
          </>}
          {tab === 'spacing' && <>
            <Section title="模块外观">
              <ColorField {...frame} field="backgroundColor" label="背景颜色" resetValue={defaultFrame.backgroundColor} />
              <Pixels {...frame} field="boxRadius" label="模块圆角" />
            </Section>
            <Section title="内外间距" action={<ResetSpacingButton onClick={() => frame.onChange(spacing)} />}>
              <SpacingDiagram top={style.boxPaddingTop} bottom={style.boxPaddingBottom} leftRight={style.boxPadding} inner={style.contentPadding} radius={style.itemRadius} />
              <Pixels {...frame} field="contentPadding" label="左右内边距" max={60} />
              <Pixels {...frame} field="boxPadding" label="左右外边距" />
              <Pixels {...frame} field="boxPaddingTop" label="上外边距" />
              <Pixels {...frame} field="boxPaddingBottom" label="下外边距" />
            </Section>
          </>}
        </div>
      </div>
    </DecSettingsPanel>
  );
}
