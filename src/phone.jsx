import React, { useState, useEffect, useSyncExternalStore } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  ChevronRight,
  Cloud,
  CloudOff,
  CircleHelp,
  Download,
  Play,
  Pause,
  Square,
  House,
  ChartNoAxesColumn,
  UserRound,
  FlaskConical,
  Layers3,
  Smartphone,
  Unlink,
  ArrowRight,
  RefreshCw,
  Stethoscope,
  Link2,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react';
import { Trainer } from './trainer.mjs';
import { getSession } from './session-store.mjs';
import { showcase, studioRoom } from './mode.mjs';
import { Top, useT, Metrics, Source, Dialog, Notice, Segment, clock, fmt } from './common.jsx';
import { Gauge, Trace } from './charts.jsx';
import { Report, History, Guidance } from './report.jsx';
import { capability } from './radio.mjs';
let store;
function useTrainer() {
  store ??= new Trainer();
  return [store, useSyncExternalStore(store.subscribe, store.get)];
}
function Battery({ value }) {
  return (
    <span className="battery">
      {value}%{' '}
      <svg viewBox="0 0 27 14" width="24" height="14" aria-hidden>
        <rect
          x=".7"
          y=".7"
          width="23"
          height="12.6"
          rx="3"
          stroke="currentColor"
          fill="none"
          strokeWidth="1.3"
        />
        <rect x="2.5" y="2.5" rx="1.3" height="9" width={(19 * value) / 100} fill="currentColor" />
        <path d="M25 4.5v5q3-2.5 0-5" fill="currentColor" />
      </svg>
    </span>
  );
}
function deviceName(conn, t) {
  if (showcase || conn.source === 'demo') return 'Orbit R4-01';
  return conn.name || t('R4 全向训练器', 'R4 Omni');
}
function Device({ state, open }) {
  const t = useT(),
    { conn, now } = state;
  const demo = conn.source === 'demo',
    connected = conn.phase === 'on';
  const label = {
    off: t('未连接', 'Offline'),
    choosing: t('选择设备', 'Choose device'),
    connecting: t('正在连接', 'Connecting'),
    waiting: t('等待数据', 'Waiting'),
    on: t('已连接', 'Connected'),
  }[conn.phase];
  return (
    <button className="device" onClick={open} data-test="device">
      <span>
        <Layers3 size={20} />
        <span className="hardwareName">{deviceName(conn, t)}</span>
      </span>
      <span className={connected ? 'linked' : ''}>
        {showcase ? null : demo ? (
          <Source source="demo" />
        ) : connected ? (
          <>
            <BluetoothConnected size={19} />
            {label}
            {now?.battery != null && <Battery value={now.battery} />}
          </>
        ) : (
          <>
            <Bluetooth size={17} />
            {label}
          </>
        )}
        <ChevronRight size={15} />
      </span>
    </button>
  );
}
function Pair({ trainer, state, close, initial }) {
  const t = useT(),
    [code, setCode] = useState(initial || ''),
    [ok, consent] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy || code.length !== 8 || !ok) return;
    setBusy(true);
    setError('');
    try {
      await trainer.bind(code);
      close();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={t('绑定康复师', 'Pair with therapist')} close={close}>
      <form onSubmit={submit}>
        <p>
          {t('向康复师索取 8 位一次性邀请码。', 'Ask your therapist for an 8-digit invitation code.')}
        </p>
        <label className="control">
          {t('邀请码', 'Invitation code')}
          <input
            className="codeInput"
            data-test="code"
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="0000 0000"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
          />
        </label>
        <div className="consent">
          <b>
            <ShieldCheck size={18} />
            {state.clinic}
          </b>
          <p>
            {t(
              '本次绑定后开始的训练将共享实时数据、侧别、时间及完整曲线。模拟记录单独标注。之前的本机记录不会上传。',
              'Your therapist can see live data, side, time and full traces for new sessions, including labeled demos. Older local sessions stay private.',
            )}
          </p>
          <p>
            {t(
              '可随时解除绑定以停止后续共享。已同步记录仍保留在后台。',
              'Unlink to stop future sharing. Previously synced records remain on the server.',
            )}
          </p>
          <label>
            <input
              type="checkbox"
              data-test="consent"
              checked={ok}
              onChange={(e) => consent(e.target.checked)}
            />
            {t('我同意共享上述数据', 'I consent to this sharing')}
          </label>
        </div>
        <Notice code={error} />
        <button
          className="primary fill"
          data-test="pair-submit"
          disabled={!ok || code.length !== 8 || busy}
          type="submit"
        >
          <Link2 />
          {t('确认绑定', 'Confirm pairing')}
        </button>
      </form>
    </Dialog>
  );
}
function Account({ state, trainer, popup, install }) {
  const t = useT();
  const link = state.link,
    locked = state.phase !== 'idle';
  const pending = state.records.filter(
    (r) => r.owner && r.owner === link?.binding && !r.sent && !r.draft,
  ).length;
  const synced = state.records.filter((r) => r.sent && r.owner === link?.binding).length;
  return (
    <section className="page account">
      <div className="sectionTitle">
        <h1>{showcase ? t('我的设备', 'My device') : t('我的设备与同步', 'Device & sync')}</h1>
      </div>
      <Device state={state} open={() => popup('device')} />
      <div className="fieldPair">
        <span>{t('训练侧别', 'Training side')}</span>
        <Segment
          disabled={locked}
          value={state.side}
          onChange={trainer.chooseSide}
          options={[
            ['L', t('左侧', 'Left')],
            ['R', t('右侧', 'Right')],
          ]}
        />
      </div>
      {showcase ? (
        <section className="linkInfo">
          <h3>{t('模拟训练', 'Simulation')}</h3>
          {studioRoom && <p>{t('本页与扫码的工作台联动。关闭页面即可断开。', 'Linked to the scanned workspace. Close this page to disconnect.')}</p>}
          <p>{t('使用模拟数据演示训练过程，无需蓝牙或账号。最多保留本页最近 10 份报告，刷新后清空。', 'Uses simulated motion without Bluetooth or an account. The last 10 reports stay in this tab until you reload.')}</p>
          {!locked && <a className="textBtn" href="/?mode=device">{t('切换至真实设备模式','Switch to device mode')}</a>}
        </section>
      ) : <section className="linkInfo">
        <div className="sectionTitle">
          <h3>
            <Stethoscope />
            {t('康复师', 'Therapist')}
          </h3>
          <span className={'linkState ' + (link && state.online ? 'good' : '')}>
            {!link
              ? t('未绑定', 'Not paired')
              : state.online
                ? t('已绑定', 'Paired')
                : t('离线', 'Offline')}
          </span>
        </div>
        {link ? (
          <>
            <div className="alias">{link.alias}</div>
            <p className="muted">
              {link.clinic} · {t('授权至', 'Until')} {t.date(link.expires, true)}
            </p>
            <p>
              {t('已同步', 'Synced')} {synced} <span className="dotsep">·</span> {t('待同步', 'Pending')}{' '}
              {pending}
            </p>
            <div className="two">
              <button
                className="secondary"
                data-test="retry"
                disabled={state.sending}
                onClick={trainer.recheck}
              >
                <RefreshCw size={16} />
                {t('同步记录', 'Sync now')}
              </button>
              <button
                className="outline"
                data-test="unlink"
                disabled={locked}
                onClick={() => popup('unlink')}
              >
                <Unlink size={16} />
                {t('解除绑定', 'Unlink')}
              </button>
            </div>
            <Notice code={state.syncError} />
          </>
        ) : (
          <>
            <p>
              {t(
                '默认只存在本机。输入康复师的邀请码后，可共享新训练的实时数据和报告。',
                'Sessions stay on this phone by default. Enter an invitation code to share new sessions and reports.',
              )}
            </p>
            <button
              className="primary fill"
              data-test="pair"
              disabled={locked || !state.ready}
              onClick={() => popup('pair')}
            >
              <Link2 />
              {t('输入邀请码', 'Enter code')}
            </button>
          </>
        )}
        {locked && (
          <p className="note">
            {t('结束本次训练后可更改绑定和侧别。', 'Finish training before changing pairing or side.')}
          </p>
        )}
      </section>}
      <div className="menu">
        <button onClick={() => (install ? install.prompt() : popup('install'))}>
          <Download />
          {t('安装到安卓桌面', 'Install on Android')}
          <ChevronRight />
        </button>
        <button onClick={() => popup('guide')}>
          <CircleHelp />
          {t('指标和数据说明', 'Measurements & data')}
          <ChevronRight />
        </button>
        {!showcase && <a href="/therapist?mode=clinic" target="_blank" rel="noopener">
          <Stethoscope />
          {t('康复师工作台', 'Therapist workspace')}
          <ChevronRight />
        </a>}
      </div>
      {!showcase && <p className="note">
        {t(
          '本机记录保存在此浏览器中。请使用个人设备，清除网站数据前先导出报告。',
          'Local records are stored in this browser. Use a personal device. Export before clearing site data.',
        )}
      </p>}
    </section>
  );
}
function Training({ trainer, state, popup, tab, finish }) {
  const t = useT(),
    { phase, now, conn, metric, points } = state;
  const idle = phase === 'idle',
    on = conn.phase === 'on',
    busy = !on && conn.phase !== 'off',
    demo = conn.source === 'demo',
    running = phase === 'run';
  const linked = !!state.link && (!state.owner ? idle : state.owner === state.link?.binding);
  const blocked = !state.ready || state.working || state.noStorage;
  return (
    <section className="training">
      <Device state={state} open={() => popup('device')} />
      <Gauge data={now} />
      <Metrics m={metric} blank={!metric.count} />
      <Trace
        points={points}
        running
        title={t('实时倾角', 'Live tilt')}
        empty={t('开始训练后显示双轴曲线', 'Start training to see both axes')}
      />
      <div className="trainBottom">
        <div className="trainMeta">
          <button onClick={() => popup('side')} disabled={!idle}>
            {t.side(state.side)}
            {idle && <ChevronRight size={14} />}
          </button>
          {metric.lastReturn != null && (
            <span>
              {t('上次回中', 'Last return')} {fmt(metric.lastReturn / 1000, 2, 's')}
            </span>
          )}
          <button onClick={() => tab('account')} data-test="sync-state">
            {studioRoom ? (
              state.relay === 'ready' ? <><Cloud />{running ? t('同步中', 'Sharing') : t('已联动', 'Linked')}</>
                : <><CloudOff />{state.relay === 'ended' ? t('请重新扫码', 'Scan again') : t('等待电脑', 'Waiting')}</>
            ) : linked ? state.online ? <Cloud /> : <CloudOff /> : <Smartphone />}
            {!studioRoom && (linked
              ? state.online
                ? running
                  ? t('共享中', 'Sharing')
                  : t('已绑定', 'Paired')
                : t('离线保存', 'Offline')
              : t('仅本机', 'Local only'))}
          </button>
        </div>
        <Notice code={state.notice} close={() => trainer.notice('')} />
        {idle ? (
          on ? (
            <div className="buttonRow">
              <button
                className="primary fill"
                data-test="start"
                disabled={blocked}
                onClick={trainer.start}
              >
                <Play fill="currentColor" />
                {t('开始训练', 'Start training')}
              </button>
            </div>
          ) : busy ? (
            <button className="secondary fill" onClick={trainer.disconnect}>
              <LoaderCircle className="spin" />
              {t('取消连接', 'Cancel connection')}
            </button>
          ) : (
            <div className="buttonRow">
              <button
                className="primary"
                data-test={studioRoom ? 'start' : 'connect'}
                disabled={blocked || (studioRoom && state.relay !== 'ready')}
                onClick={showcase ? trainer.demo : trainer.connect}
              >
                {studioRoom ? <><Play fill="currentColor" />{t('开始训练', 'Start training')}</>
                  : <><Bluetooth />{t('连接蓝牙', 'Connect BLE')}</>}
              </button>
            </div>
          )
        ) : (
          <div className="buttonRow">
            {running ? (
              <button className="primary" data-test="pause" onClick={() => trainer.pause()}>
                <Pause fill="currentColor" />
                {t('暂停训练', 'Pause')}
              </button>
            ) : state.full ? (
              <button className="secondary" onClick={() => popup('discard')}>
                {t('放弃记录', 'Discard')}
              </button>
            ) : !on && state.source === 'ble' ? (
              <button
                className="primary"
                disabled={busy}
                data-test="reconnect"
                onClick={showcase ? trainer.demo : trainer.connect}
              >
                <Bluetooth />
                {busy ? t('正在连接', 'Connecting') : t('重新连接', 'Reconnect')}
              </button>
            ) : (
              <button className="primary" disabled={blocked} data-test="resume" onClick={trainer.resume}>
                <Play fill="currentColor" />
                {t('继续训练', 'Resume')}
              </button>
            )}
            <button className="secondary" disabled={blocked} data-test="finish" onClick={finish}>
              <Square fill="currentColor" size={14} />
              {t('结束', 'Finish')}
            </button>
          </div>
        )}
        {!idle && !running && (
          <button className="textBtn compact" data-test="discard" onClick={() => popup('discard')}>
            {t('放弃本次记录', 'Discard session')}
          </button>
        )}
        {on && !now?.limit && (
          <p className="note">
            {t('未接入触点，触限与回中不可用。', 'No switch. Contacts and returns unavailable.')}
          </p>
        )}
      </div>
    </section>
  );
}
function DeviceDetails({ state, trainer, close }) {
  const t = useT(),
    { conn, now } = state,
    on = conn.phase === 'on',
    demo = conn.source === 'demo';
  return (
    <Dialog title={t('设备连接', 'Device connection')} close={close}>
      <div className="equipment">
        <img src="/wearable.webp" alt="AnkleScope R4" />
        <div>
          <b>{deviceName(conn, t)}</b>
          <p>
            {showcase ? t('模拟数据演示', 'Simulated data') : demo
              ? t('正在播放模拟数据', 'Simulated data')
              : on
                ? t('已连接', 'Connected')
                : t('蓝牙未就绪', 'Bluetooth not ready')}
          </p>
          <span>{showcase ? 'R4 · 25 Hz' : demo ? t('仅体验', 'Demo only') : 'BLE · R4 v1'}</span>
        </div>
      </div>
      {!showcase && !demo && <Notice code={capability() || conn.error} />}
      {studioRoom ? <p>{t('点「开始训练」后，电脑会同步显示模拟训练。无需连接硬件。', 'Start training to share simulated motion with the desktop. No hardware required.')}</p> : showcase ? <p>{t('点「连接蓝牙」即可演示双轴运动、触限与回中。此模式不连接硬件。','Tap Connect BLE to simulate tilt, contacts and return time. No hardware is connected.')}</p> : on ? (
        <>
          <dl className="kv">
            {[
              [t('接收帧数', 'Packets received'), trainer.radio.rows],
              [
                t('触限开关', 'Limit switch'),
                !now?.limit
                  ? t('无数据', 'Unavailable')
                  : now.contact
                    ? t('已接触', 'Closed')
                    : t('未接触', 'Open'),
              ],
              [t('设备电量', 'Battery'), now?.battery == null ? '—' : now.battery + '%'],
            ].map(([a, b]) => (
              <div key={a}>
                <dt>{a}</dt>
                <dd>{b}</dd>
              </div>
            ))}
          </dl>
          {demo ? (
            <p>
              {t(
                '模拟记录单独保存，结束本次训练即可退出。',
                'Demo sessions are stored separately. Finish training to leave the demo.',
              )}
            </p>
          ) : (
            <button
              className="secondary fill"
              data-test="disconnect"
              onClick={() => {
                trainer.disconnect();
                close();
              }}
            >
              <Unlink />
              {t('断开蓝牙', 'Disconnect BLE')}
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            {t(
              '打开训练器电源，在安卓 Chrome 里选择 AnkleScope R4。系统可能请求附近设备权限。',
              'Power on the trainer, then select AnkleScope R4 in Chrome on Android. Allow nearby devices when prompted.',
            )}
          </p>
          <p>
            {t(
              '需要兼容 R4 v1 的固件。录制时请保持页面在前台。',
              'R4 v1 firmware is required. Keep this page in the foreground while recording.',
            )}
          </p>
          <button
            className="primary fill"
            disabled={conn.phase !== 'off' || (state.phase !== 'idle' && state.source === 'demo')}
            onClick={() => {
              trainer.connect();
              close();
            }}
          >
            <Bluetooth />
            {t('连接蓝牙', 'Connect BLE')}
          </button>
          {state.phase === 'idle' && conn.phase === 'off' && (
            <button className="secondary fill" data-test="sample-session" disabled={!state.ready || state.working || state.noStorage}
              onClick={() => { close(); trainer.demo(); }}>
              <FlaskConical />
              {t('使用模拟数据训练', 'Train with simulated data')}
            </button>
          )}
        </>
      )}
    </Dialog>
  );
}
export function Phone() {
  const [trainer, state] = useTrainer(),
    t = useT();
  const [page, setPage] = useState('train'),
    [modal, popup] = useState(''),
    [item, setItem] = useState(null),
    [filter, setFilter] = useState(showcase ? 'demo' : 'ble');
  const [install, prompt] = useState(window.installEvent || null),
    [error, setError] = useState('');
  const [prefill, setPrefill] = useState('');
  const close = () => {
    popup('');
    setError('');
    setPrefill('');
  };
  useEffect(() => {
    if (showcase || !state.ready) return;
    const checkInvite = () => {
      const code = new URLSearchParams(location.hash.slice(1)).get('pair');
      if (!code) return;
      history.replaceState({}, '', location.pathname + location.search);
      if (!/^\d{8}$/.test(code)) return;
      if (state.phase !== 'idle') return;
      setPage('account');
      setItem(null);
      if (state.link) {
        popup('already');
        return;
      }
      setPrefill(code);
      popup('pair');
    };
    checkInvite();
    window.addEventListener('hashchange', checkInvite);
    return () => window.removeEventListener('hashchange', checkInvite);
  }, [state.ready, state.link, state.phase]);
  const tab = (p) => {
    setPage(p);
    setItem(null);
    close();
    window.scrollTo(0, 0);
  };
  const open = async (r) => {
    try {
      const entry = await getSession(r.id);
      if (entry) {
        setItem(entry);
        window.scrollTo(0, 0);
      } else setError('missing');
    } catch {
      setError('storage');
    }
  };
  const finish = async () => {
    const item = await trainer.finish();
    if (item) {
      setFilter(item.source);
      tab('history');
      setItem(item);
    }
  };
  useEffect(() => {
    const ready = (e) => {
      e.preventDefault();
      prompt(e);
    };
    const done = () => prompt(null);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  return (
    <div className="phone">
      <Top
        extra={
          <button
            className="icon"
            data-test="help"
            aria-label={t('使用说明', 'Help')}
            onClick={() => popup('guide')}
          >
            <CircleHelp size={19} />
          </button>
        }
      />
      <main>
        {page !== 'train' && state.phase !== 'idle' && (
          <button className="runningBar noPrint" onClick={() => tab('train')}>
            <span>
              {state.phase === 'run' ? t('训练中', 'Training') : t('训练已暂停', 'Paused')} ·{' '}
              {clock(state.metric.elapsed)}
            </span>
            {t('返回训练', 'Return')}
            <ArrowRight size={16} />
          </button>
        )}
        {page === 'train' && <Training {...{ trainer, state, popup, tab, finish }} />}
        {page === 'account' && <Account {...{ trainer, state, popup, install }} />}
        {page === 'history' && error && <Notice code={error} close={() => setError('')} />}
        {page === 'history' &&
          (item ? (
            <Report
              item={{ ...item, ...state.records.find((r) => r.id === item.id) }}
              binding={state.link?.binding}
              close={() => setItem(null)}
              remove={async () => {
                await trainer.remove(item.id);
                setItem(null);
              }}
              rescue={async () => {
                await trainer.rescue(item);
                setItem({ ...item, draft: false });
              }}
            />
          ) : (
            <History
              state={state}
              source={filter}
              change={setFilter}
              open={open}
              train={() => tab('train')}
            />
          ))}
      </main>
      <nav className="bottomNav" aria-label={t('主导航', 'Navigation')}>
        {[
          [House, 'train', t('训练', 'Train')],
          [ChartNoAxesColumn, 'history', t('记录', 'History')],
          [UserRound, 'account', t('我的', 'Profile')],
        ].map(([I, id, label]) => (
          <button
            key={id}
            aria-current={page === id ? 'page' : undefined}
            data-test={id}
            onClick={() => tab(id)}
          >
            <I fill={id === 'train' && page === id ? 'currentColor' : 'none'} />
            {label}
            {id === 'account' && state.link && <i className={state.online ? 'ok' : ''} />}
          </button>
        ))}
      </nav>
      {modal === 'device' && <DeviceDetails {...{ state, trainer, close }} />}
      {modal === 'side' && (
        <Dialog title={t('选择训练侧别', 'Training side')} close={close}>
          <Segment
            value={state.side}
            onChange={(k) => {
              trainer.chooseSide(k);
              close();
            }}
            options={[
              ['L', t('左侧', 'Left')],
              ['R', t('右侧', 'Right')],
            ]}
          />
          <p>
            {t(
              '侧别用于区分记录，左右倾角始终以装置坐标为准。',
              'Side labels separate records. Tilt directions always follow device coordinates.',
            )}
          </p>
        </Dialog>
      )}
      {modal === 'pair' && <Pair initial={prefill} {...{ trainer, state, close }} />}
      {modal === 'already' && (
        <Dialog title={t('已有绑定', 'Already paired')} close={close}>
          <Notice code="already" />
        </Dialog>
      )}
      {modal === 'unlink' && (
        <Dialog title={t('解除绑定？', 'Unlink this phone?')} close={close}>
          <p>
            {t(
              '新记录将停止共享，待同步记录只保留在本机。康复师已收到的记录不变。',
              'New sessions will stop syncing. Pending sessions stay on this phone. Shared copies will remain with your therapist.',
            )}
          </p>
          <Notice code={error} />
          <button
            className="primary fill"
            data-test="confirm-unlink"
            onClick={async () => {
              try {
                await trainer.unlink();
                close();
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            {t('确认解除', 'Unlink')}
          </button>
        </Dialog>
      )}
      {modal === 'discard' && (
        <Dialog title={t('放弃本次训练？', 'Discard this session?')} close={close}>
          <p>{t('本次记录不会保留。', 'This session will not be saved.')}</p>
          <button
            className="primary fill"
            onClick={async () => {
              await trainer.finish(true);
              close();
            }}
          >
            {t('确认放弃', 'Discard')}
          </button>
        </Dialog>
      )}
      {modal === 'guide' && (
        <Dialog title={t('训练记录说明', 'Training guide')} close={close}>
          {studioRoom ? <p>{t('点「开始训练」后，电脑会同步显示模拟训练。无需连接硬件。', 'Start training to share simulated motion with the desktop. No hardware required.')}</p> : showcase ? <p>{t('点「连接蓝牙」播放模拟训练。报告只在本页保留，可在刷新前导出。','Connect BLE starts a simulation. Export your report before reloading this page.')}</p> : <>
          <p>
            {t(
              '打开 R4，连接蓝牙并选择设备。确认收到数据后再开始记录。没有设备时，点击顶部设备栏选择「使用模拟数据训练」。',
              'Power on R4 and select the device via Bluetooth. Start after data arrives, or open device details to train with simulated data.',
            )}
          </p>
          <p>
            {t(
              '在「我的」输入康复师邀请码后，新训练会同步。请保持页面在前台。',
              'Pair in Profile to share new sessions. Keep the app in the foreground.',
            )}
          </p>
          </>}
          <Guidance />
          <button className="secondary fill" onClick={() => tab('account')}>
            {showcase ? t('我的设备','My device') : t('设备与同步', 'Device & sync')}
            <ChevronRight />
          </button>
        </Dialog>
      )}
      {modal === 'install' && (
        <Dialog title={t('安装到安卓桌面', 'Install on Android')} close={close}>
          <p>
            {t(
              '用安卓 Chrome 打开此应用。在浏览器右上角菜单中选择「添加到主屏幕」或「安装应用」。',
              'Open this app in Chrome on Android. In the browser menu select Add to Home screen or Install app.',
            )}
          </p>
          <p>
            {t(
              '网页蓝牙需可信 HTTPS 或手机本机 localhost。普通局域网 HTTP 地址不可用。',
              'Bluetooth requires trusted HTTPS or localhost on your phone. A plain HTTP address on Wi-Fi will not work.',
            )}
          </p>
        </Dialog>
      )}
    </div>
  );
}
