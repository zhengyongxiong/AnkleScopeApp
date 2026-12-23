import React, { useState, useRef, useEffect, useContext, useMemo, createContext } from 'react';
import {
  X,
  Clock3,
  RotateCcw,
  Layers3,
  CheckCheck as CloudCheck,
  CloudOff,
  CloudUpload,
  FlaskConical,
  Bluetooth,
  Smartphone,
  Info,
  AlertCircle,
  ChevronRight,
  Activity,
  ArrowLeft,
} from 'lucide-react';
export const Language = createContext();
export const useT = () => useContext(Language);
export function LanguageProvider({ children, desk }) {
  const key = desk ? 'as-v1-desk-lang' : 'as-v1-lang';
  const [language, set] = useState(() => {
    try {
      return localStorage.getItem(key) === 'en' ? 'en' : 'zh';
    } catch {
      return 'zh';
    }
  });
  const en = language === 'en';
  const value = useMemo(() => {
    const t = (cn, eng) => (en ? eng : cn);
    t.en = en;
    t.toggle = () => set(en ? 'zh' : 'en');
    t.date = (when, full = false) =>
      new Intl.DateTimeFormat(en ? 'en-GB' : 'zh-CN', {
        ...(full ? { year: 'numeric' } : {}),
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(when));
    t.time = (when) =>
      new Intl.DateTimeFormat(en ? 'en-GB' : 'zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(when));
    t.side = (side) =>
      side === 'R' ? t('右侧', 'Right') : side === 'L' ? t('左侧', 'Left') : t('未指定', 'Unspecified');
    return t;
  }, [en]);
  useEffect(() => {
    try {
      localStorage.setItem(key, language);
    } catch {}
    document.documentElement.lang = en ? 'en' : 'zh-Hans';
    document.title =
      'AnkleScope / ' +
      (desk ? value('康复师工作台', 'Therapist workspace') : value('全向平衡训练', 'Balance training'));
  }, [en, key, language, desk]);
  return <Language.Provider value={value}>{children}</Language.Provider>;
}
export function Wordmark() {
  return (
    <span className="word" aria-label="AnkleScope">
      <span>AnkleScope</span>
      <i />
      <i />
    </span>
  );
}
export function LangSwitch() {
  const t = useT();
  return (
    <button
      className="lang"
      data-test="lang"
      lang={t.en ? 'zh' : 'en'}
      aria-label={t('Switch to English', '切换至中文')}
      onClick={t.toggle}
    >
      {t('EN', '中文')}
    </button>
  );
}
export function Top({ desk = false, extra }) {
  const t = useT();
  return (
    <header className="top">
      <Wordmark />
      {desk && <b className="workspace">{t('康复师工作台', 'Therapist workspace')}</b>}
      <div className="topActions">
        {extra}
        <LangSwitch />
      </div>
    </header>
  );
}
export function Dialog({ title, close, children, large = false }) {
  const ref = useRef(null),
    t = useT();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={large ? 'large' : ''}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogBody">
        <div className="dialogHead">
          <h2>{title}</h2>
          <div className="row">
            <LangSwitch />
            <button className="icon" data-test="close" aria-label={t('关闭', 'Close')} onClick={close}>
              <X />
            </button>
          </div>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Empty({ icon: Icon = Activity, title, children }) {
  return (
    <div className="empty">
      <Icon size={34} strokeWidth={1.5} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Back({ children, onClick }) {
  return (
    <button className="back" data-test="back" onClick={onClick}>
      <ArrowLeft size={18} />
      {children}
    </button>
  );
}
export const fmt = (n, digits = 1, suffix = '') => (n == null ? '—' : n.toFixed(digits) + suffix);
export function clock(ms) {
  const s = Math.floor((ms || 0) / 1000),
    z = (n) => String(n).padStart(2, '0');
  return (
    (s >= 3600 ? z(Math.floor(s / 3600)) + ':' : '') + z(Math.floor((s % 3600) / 60)) + ':' + z(s % 60)
  );
}
export function Metrics({ m, blank = false }) {
  const t = useT();
  return (
    <div className="metrics">
      <div>
        <span>
          <Clock3 />
          {t('训练时长', 'Duration')}
        </span>
        <strong data-test="elapsed">{clock(m?.elapsed)}</strong>
      </div>
      <div>
        <span>
          <Layers3 />
          {t('触限次数', 'Contacts')}
        </span>
        <strong data-test="hits">{blank ? '—' : (m?.hits ?? '—')}</strong>
      </div>
      <div>
        <span>
          <RotateCcw />
          {t('平均回中', 'Avg. return')}
        </span>
        <strong data-test="avg">
          {blank ? '—' : fmt(m?.avg == null ? null : m.avg / 1000, 2)}
          {!blank && m?.avg != null && <small> s</small>}
        </strong>
      </div>
    </div>
  );
}
export function Source({ source }) {
  const t = useT(),
    demo = source === 'demo',
    I = demo ? FlaskConical : Bluetooth;
  return (
    <span className={'source ' + (demo ? 'demo' : '')}>
      <I size={14} />
      {demo ? t('模拟', 'Demo') : t('设备', 'Device')}
    </span>
  );
}
export function RecordStatus({ item, binding }) {
  const t = useT();
  const [I, label] = item.draft
    ? [AlertCircle, t('草稿', 'Draft')]
    : item.sent
      ? [CloudCheck, t('已同步', 'Synced')]
      : !item.owner
        ? [Smartphone, t('仅本机', 'Local only')]
        : item.owner === binding
          ? [CloudUpload, t('待同步', 'Pending')]
          : [CloudOff, t('授权已失效', 'Grant expired')];
  return (
    <span className={'syncLabel ' + (item.sent ? 'sent' : '')}>
      <I size={14} />
      {label}
    </span>
  );
}
export function RecordRow({ item, binding, open, desk = false }) {
  const t = useT(),
    m = item.metrics;
  return (
    <button type="button" className="recordRow" data-test="record" onClick={() => open(item)}>
      <span className="recordDate">
        {t.date(item.started)}
        <small>
          {t.side(item.side)} · {fmt(m.peak, 1, '°')} {t('峰值', 'peak')}
        </small>
      </span>
      <span className="recordNum">
        {clock(m.elapsed)}
        <small>
          {m.hits ?? '—'} {t('次触限', m.hits === 1 ? 'hit' : 'hits')} ·{' '}
          {fmt(m.avg == null ? null : m.avg / 1000, 2, ' s')}
        </small>
      </span>
      {!desk && <RecordStatus item={item} binding={binding} />}
      <ChevronRight size={17} />
    </button>
  );
}
export function Segment({ options, value, onChange, disabled = false }) {
  return (
    <div className="segment">
      {options.map(([key, label]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          data-test={'seg-' + key}
          disabled={disabled}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function SourceSwitch({ source, change, counts }) {
  const t = useT();
  return (
    <Segment
      value={source}
      onChange={change}
      options={[
        [
          'ble',
          <>
            <Bluetooth size={16} />
            {t('设备记录', 'Device')}
            {counts ? ' · ' + counts.ble : ''}
          </>,
        ],
        [
          'demo',
          <>
            <FlaskConical size={16} />
            {t('模拟记录', 'Demo')}
            {counts ? ' · ' + counts.demo : ''}
          </>,
        ],
      ]}
    />
  );
}
export function message(t, key) {
  const m = {
    insecure: [
      '请使用 HTTPS，或通过 USB 转发后打开 localhost。',
      'Use HTTPS or open localhost via USB forwarding.',
    ],
    unsupported: [
      '当前浏览器未提供网页蓝牙。请用安卓 Chrome 打开。',
      'Web Bluetooth is unavailable here. Open in Chrome on Android.',
    ],
    choose: [
      '无法打开蓝牙列表。请检查系统蓝牙和附近设备权限。',
      'Check Bluetooth and nearby device permissions.',
    ],
    cancel: [
      '未选择设备。请确认 R4 已开机并在附近。',
      'No device selected. Check that R4 is powered on and nearby.',
    ],
    different: [
      '请选择开始这次训练的设备，或先结束并保存本次记录。',
      'Reconnect the original device, or save the session before switching.',
    ],
    denied: [
      '蓝牙权限未开启。请检查 Chrome 的附近设备权限。',
      'Allow nearby devices in Chrome and Android settings.',
    ],
    service: [
      '找不到 R4 服务或通知特征，请核对固件版本。',
      'R4 service or notify characteristic not found. Check firmware.',
    ],
    connect: [
      '连接失败。请检查电源和蓝牙，再试一次。',
      'Connection failed. Check power and Bluetooth, then retry.',
    ],
    subscribe: [
      '设备未接受数据订阅。请检查通知特征。',
      'Device did not accept notifications. Check its GATT characteristic.',
    ],
    protocol: ['数据格式与 R4 v1 不符，已断开。', 'Expected R4 v1 packets. Disconnected.'],
    frame: ['设备数据格式异常，已停止接收。', 'Invalid sensor frame. Stream stopped.'],
    source: ['收到的来源标记与连接方式不符。', 'Data source does not match the active connection.'],
    sensor: [
      '设备未就绪。请检查 IMU 及水平校准。',
      'Device not ready. Check IMU and neutral calibration.',
    ],
    timeout: ['蓝牙连接超时，请靠近设备后重试。', 'Bluetooth timed out. Move closer and try again.'],
    dropped: ['蓝牙已断开，请重新连接。', 'Bluetooth disconnected. Reconnect to continue.'],
    stale: [
      '设备数据中断，已停止计时。请重新连接。',
      'Device stopped streaming. Timer stopped. Reconnect to continue.',
    ],
    empty: [
      '已订阅，但没有收到有效数据，请检查固件。',
      'No sensor packets after subscription. Check firmware.',
    ],
    offline: [
      '暂时联系不到后台，请检查网络后重试。',
      'Server unavailable. Check your connection and retry.',
    ],
    storage: [
      '本机存储不可用或空间不足，请检查浏览器设置。',
      'Browser storage is unavailable or full. Check site settings.',
    ],
    revoked: [
      '原共享授权已失效，当前记录仅保留在本机。',
      'Pairing expired. Current session stays on this phone.',
    ],
    expired: ['登录或绑定已失效，请重新验证。', 'Session expired. Sign in or pair again.'],
    invite: [
      '邀请码无效或已过期，请向康复师申请新码。',
      'Invalid or expired code. Request a new one from your therapist.',
    ],
    already: ['本机已绑定，请先解除原绑定。', 'Already paired. Unlink this device first.'],
    setup: [
      '后台尚未启用。请站点管理员在 Cloudflare 中设置 THERAPIST_KEY 密钥并重新部署。',
      'Workspace unavailable. The site owner must set the THERAPIST_KEY secret in Cloudflare and redeploy.',
    ],
    login: ['登录密钥不正确。', 'Incorrect access key.'],
    rate: ['尝试过于频繁，请稍后再试。', 'Too many attempts. Try again in a minute.'],
    short: [
      '数据不足 0.2 秒，请继续训练或放弃本次记录。',
      'Less than 0.2 s of data. Resume or discard this session.',
    ],
    max: [
      '已达到单次记录上限，请保存后开始新一组。',
      'Session limit reached. Save before starting another.',
    ],
    hidden: ['页面进入后台，训练已暂停。', 'Training paused while the app was in the background.'],
    invalid: [
      '记录未通过后台校验，原始数据保留在本机。',
      'Server validation failed. Data retained on this phone.',
    ],
    scope: [
      '共享授权已更换，记录不会上传到其他账户。',
      'Pairing changed. Sessions will not transfer to another account.',
    ],
    conflict: ['这条记录与后台版本有冲突，已保留本地副本。', 'Record conflict. Local copy retained.'],
    alias: ['请填写 1 到 32 个字符的代号。', 'Enter a 1–32 character alias.'],
    busy: [
      '另一个窗口正在记录。请先结束那边的训练。',
      'Another tab is recording. Finish that session first.',
    ],
    missing: ['此记录已移除。', 'Record no longer available.'],
  };
  return t(...(m[key] || ['操作未完成，请重试。', 'Could not complete this action. Please try again.']));
}
export function Notice({ code, close }) {
  const t = useT();
  if (!code) return null;
  return (
    <div className="notice" role="status">
      <Info size={17} />
      <span>{message(t, code)}</span>
      {close && (
        <button className="icon" aria-label={t('关闭', 'Close')} onClick={close}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}
