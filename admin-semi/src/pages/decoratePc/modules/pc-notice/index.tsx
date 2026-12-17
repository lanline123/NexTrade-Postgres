import { registerPcModule, type ModuleDef } from '../../contract/pcModuleContract';
import { defaultFrame } from '../../../../../../shared/pc-notice/notice';

const def: ModuleDef = {
  type: 'pc-notice', label: '公告', group: '营销活动',
  defaults: () => ({
    template: 'classic', text: '公告内容', noticeList: [{ text: '公告内容' }],
    playMode: 'static', speed: 60, interval: 4, pauseOnHover: 1,
    showIcon: 1, icoPic: {}, showMore: 0, moreLink: {},
    frame: { ...defaultFrame },
  }),
  settings: [], // 专用面板见 Settings.tsx
  summary: (m) => String(m.text || '').slice(0, 20),
};

registerPcModule(def);
export default def;
