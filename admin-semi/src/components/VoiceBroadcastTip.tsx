import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { activateVoice, isVoiceSupported, loadVoiceSettings, saveVoiceSettings } from '../voice';

const DISMISS_KEY = 'voiceBroadcastTipDismissed';

export default function VoiceBroadcastTip() {
  const { t } = useI18n();
  const [sessionDismissed, setSessionDismissed] = useState(false);
  const [persistDismissed, setPersistDismissed] = useState(false);
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    try {
      setPersistDismissed(localStorage.getItem(DISMISS_KEY) === '1');
    } catch {
      setPersistDismissed(false);
    }
    setActivated(loadVoiceSettings().activated);
  }, []);

  const visible = isVoiceSupported() && !activated && !persistDismissed && !sessionDismissed;
  if (!visible) return null;

  const dismissForever = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    setPersistDismissed(true);
  };

  const activate = async () => {
    const ok = await activateVoice();
    if (!ok) return;
    const settings = loadVoiceSettings();
    const next = { ...settings, activated: true };
    saveVoiceSettings(next);
    setActivated(true);
    window.dispatchEvent(new CustomEvent('admin-voice-open-settings'));
  };

  return (
    <div className="voice-broadcast-tip">
      {/* 原版有：橙色麦克风图标（VoiceBroadcast 引导条） */}
      <span className="voice-tip-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0" />
          <path d="M12 19v3" />
        </svg>
      </span>
      <span className="voice-tip-text">{t('开启语音播报，新订单、售后等重要消息将自动语音提醒。')}</span>
      <span className="voice-tip-actions">
        <button type="button" className="voice-tip-btn voice-tip-btn-plain" onClick={dismissForever}>{t('不再提醒')}</button>
        <button type="button" className="voice-tip-btn voice-tip-btn-plain" onClick={() => setSessionDismissed(true)}>{t('暂不')}</button>
        <button type="button" className="voice-tip-btn voice-tip-btn-primary" onClick={() => void activate()}>{t('立即开启')}</button>
      </span>
    </div>
  );
}
