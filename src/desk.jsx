import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Plus,
  UserRound,
  Search,
  ArrowRight,
  ChevronRight,
  LogOut,
  UserRoundPlus,
  Copy,
  Check,
  KeyRound,
  QrCode,
  Download,
  Settings2,
  Trash2,
  Unlink,
  Smartphone,
  SquareActivity,
} from 'lucide-react';
import { Top, useT, Dialog, Notice, Metrics, SourceSwitch, Empty, Back, fmt, clock } from './common.jsx';
import { Report, Comparison, exportList } from './report.jsx';
import { Trace } from './charts.jsx';
import { api } from './local.mjs';
import { InviteQR } from './invite.jsx';
import { analyze } from '../shared/telemetry.mjs';

function Login({ login, clinic, initial }) {
  const t = useT();
  const [secret, setSecret] = useState(''),
    [error, setError] = useState(initial),
    [working, setWorking] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (working || !secret.trim()) return;
    setWorking(true);
    setError('');
    try {
      await api('t/login', { secret: secret.trim() });
      login();
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="desktop">
      <Top desk />
      <main className="login">
        <div className="loginArt">
          <img src="/wearable.webp" alt="AnkleScope R4" />
          <b>
            AnkleScope <i>R4</i>
          </b>
        </div>
        <form onSubmit={submit}>
          <h1>{t('康复师登录', 'Therapist sign in')}</h1>
          <p className="sub">{clinic || 'AnkleScope Lab'}</p>
          <label className="control">
            {t('工作台密钥', 'Workspace key')}
            <input
              type="password"
              required
              data-test="password"
              value={secret}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={t('输入康复师专用密钥', 'Private therapist key')}
            />
          </label>
          <Notice code={error} />
          <button
            className="primary fill"
            data-test="login"
            type="submit"
            disabled={!secret.trim() || working}
          >
            {t('登录', 'Sign in')}
            <ArrowRight />
          </button>
          <p className="muted">
            {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
              ? t('本机服务密钥见 .private/therapist.txt。使用 Wrangler 时请填写本地开发密钥。',
                  'For the Node server use .private/therapist.txt. For Wrangler use the local development key.')
              : t('请使用站点管理员配置的工作台密钥。请勿发给训练者。',
                  'Use the workspace key set by the site owner. Never share it with participants.')}
          </p>
          <a className="textBtn" href="/?mode=device">
            <Smartphone />
            {t('打开训练端', 'Open training app')}
          </a>
        </form>
      </main>
    </div>
  );
}
function Invite({ person, onCreated, close }) {
  const t = useT(),
    [alias, setAlias] = useState(''),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false);
  const [invite, setInvite] = useState(null),
    [now, tick] = useState(Date.now()),
    [copied, setCopy] = useState(false);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const expired = invite && invite.expires <= now;
  async function submit(e) {
    e.preventDefault();
    if (working || (!person && !alias.trim())) return;
    setWorking(true);
    setError('');
    setCopy(false);
    try {
      const result = await api('t/invite', person ? { id: person.id } : { alias });
      setInvite(result);
      onCreated(result.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <Dialog title={t('邀请训练者', 'Invite participant')} close={close}>
      {!invite ? (
        <form onSubmit={submit}>
          {person ? (
            <>
              <h3>{person.alias}</h3>
              <p>
                {t(
                  '新码会让旧邀请码失效。新手机确认绑定后，原手机会自动解绑。',
                  'The previous code expires immediately. Pairing a new phone will revoke the previous phone.',
                )}
              </p>
            </>
          ) : (
            <>
              <label className="control">
                {t('训练者代号', 'Participant alias')}
                <input
                  data-test="alias"
                  placeholder={t('例如  队员 07', 'For example, Athlete 07')}
                  value={alias}
                  maxLength={32}
                  onChange={(e) => setAlias(e.target.value)}
                  required
                />
              </label>
              <p>
                {t(
                  '使用代号即可，无需真实姓名和联系方式。',
                  'Use an alias. No legal name or contact details needed.',
                )}
              </p>
            </>
          )}
          <Notice code={error} />
          <button
            data-test="generate"
            className="primary fill"
            disabled={working || (!person && !alias.trim())}
          >
            {t('生成邀请码', 'Generate code')}
            <ArrowRight />
          </button>
        </form>
      ) : (
        <div className="inviteResult">
          <h3>{invite.alias}</h3>
          {!expired && <InviteQR code={invite.code} />}
          <div className="inviteCode" data-test="invitation">
            {expired ? '—' : invite.code.slice(0, 4) + ' ' + invite.code.slice(4)}
          </div>
          <b>
            {expired
              ? t('已过期，请重新邀请', 'Expired. Create a new invitation.')
              : t('仅用一次 · 剩余 ', 'Single use · ') + clock(invite.expires - now)}
          </b>
          <p>
            {t(
              '请让训练者在手机端打开「我的」，输入邀请码并确认共享。',
              'Ask the participant to open Profile on the training app, enter this code and confirm sharing.',
            )}
          </p>
          <div className="two">
            <button
              className="secondary"
              disabled={expired}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite.code);
                  setCopy(true);
                } catch {
                  window.getSelection()?.selectAllChildren(document.querySelector('.inviteCode'));
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? t('已复制', 'Copied') : t('复制', 'Copy')}
            </button>
            <button className="primary" data-test="invite-done" onClick={close}>
              {t('完成', 'Done')}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
function Manage({ person, close, invite, updated }) {
  const t = useT(),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState('');
  async function perform() {
    try {
      await api('t/' + confirm, { id: person.id });
      updated(confirm === 'delete');
      close();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Dialog title={t('管理训练者', 'Manage participant')} close={close}>
      <h3>{person.alias}</h3>
      <p className="sub">ID · {person.id.slice(0, 8)}</p>
      {confirm ? (
        <>
          <p>
            {confirm === 'delete'
              ? t(
                  '永久移除该代号及其在后台的全部记录，并撤销手机授权。手机本地记录会保留。',
                  'Permanently delete this profile and all server records, and revoke phone access. Local phone records remain.',
                )
              : t(
                  '撤销手机绑定和待使用邀请码。历史记录会保留。',
                  'Revoke this phone and any active invite. Past records will remain.',
                )}
          </p>
          <button className="primary fill" data-test="confirm-manage" onClick={perform}>
            {t('确认操作', 'Confirm')}
          </button>
        </>
      ) : (
        <div className="menu">
          <button onClick={invite}>
            <KeyRound />
            {t('重新邀请', 'New invitation')}
            <ChevronRight />
          </button>
          <button data-test="revoke" onClick={() => setConfirm('revoke')}>
            <Unlink />
            {t('撤销绑定', 'Revoke pairing')}
            <ChevronRight />
          </button>
          <button className="danger" onClick={() => setConfirm('delete')}>
            <Trash2 />
            {t('删除档案和记录', 'Delete profile and sessions')}
            <ChevronRight />
          </button>
        </div>
      )}
      <Notice code={error} />
    </Dialog>
  );
}
export function PersonList({ people, pick, selected, create, watch }) {
  const t = useT(),
    [query, set] = useState('');
  const shown = people.filter(
    (p) =>
      (!watch || p.live) &&
      (p.alias + ' ' + p.id.slice(0, 8)).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <aside className="people">
      <label className="search">
        <Search size={18} />
        <input
          type="search"
          aria-label={t('搜索训练者', 'Search participants')}
          placeholder={t('搜索代号或编号', 'Find alias or ID')}
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {create && <button data-test="invite" className="primary fill" onClick={create}>
        <Plus />
        {t('邀请训练者', 'Invite participant')}
      </button>}
      <div className="roster">
        {shown.map((p) => (
          <button
            key={p.id}
            className="person"
            aria-pressed={selected === p.id}
            data-test="person"
            onClick={() => pick(p.id)}
          >
            {p.initials ? <i className="portrait">{p.initials}</i> : <UserRound />}
            <span>
              <b>{p.alias}</b>
              <small>{p.id.slice(0, 8)}</small>
            </span>
            {p.live && <i className="statusDot" />}
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      {!shown.length && (
        <p className="muted">
          {query
            ? t('没有匹配的训练者', 'No matches')
            : watch
              ? t('暂无实时训练', 'No live sessions')
              : t('还没有训练者', 'No participants yet')}
        </p>
      )}
    </aside>
  );
}
export function SavedList({ records, open }) {
  const t = useT();
  return (
    <section className="sessions">
      <div className="sectionTitle">
        <h2>{t('近期训练记录', 'Recent sessions')}</h2>
        <button className="simple" disabled={!records.length} onClick={() => exportList(t, records)}>
          <Download />
          {t('导出 CSV', 'Export CSV')}
        </button>
      </div>
      {records.length ? (
        <div className="recordTable">
          <div className="tableHead">
            <span>{t('日期', 'Date')}</span>
            <span>{t('侧别', 'Side')}</span>
            <span>{t('时长', 'Time')}</span>
            <span>{t('触限', 'Contacts')}</span>
            <span>{t('平均回中', 'Avg. return')}</span>
            <span>{t('峰值', 'Peak')}</span>
            <span />
          </div>
          {records.map((r) => (
            <button key={r.id} data-test="desk-row" onClick={() => open(r)}>
              <span>{t.date(r.started)}</span>
              <span>{t.side(r.side)}</span>
              <span>{clock(r.metrics.elapsed)}</span>
              <span>{r.metrics.hits ?? '—'}</span>
              <span>{fmt(r.metrics.avg == null ? null : r.metrics.avg / 1000, 2, ' s')}</span>
              <span>{fmt(r.metrics.peak, 1, '°')}</span>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      ) : (
        <p className="sub">
          {t(
            '手机结束并保存训练后，会在这里显示报告。',
            'Finished sessions appear here after the phone syncs.',
          )}
        </p>
      )}
    </section>
  );
}
function Detail({ person, detail, view, setView, manage, invite, expire }) {
  const t = useT(),
    [latest, setLatest] = useState(null),
    [report, setReport] = useState(null),
    [error, setError] = useState('');
  const live = detail.live?.source === view ? detail.live : null;
  const records = detail.records.filter((x) => x.source === view),
    lastId = records[0]?.id;
  const selected = latest?.id === lastId ? latest : null;
  useEffect(() => {
    let cancelled = false;
    setError('');
    setLatest(null);
    if (lastId)
      api('t/session/' + lastId)
        .then((r) => {
          if (!cancelled && r.person === person.id) setLatest(r);
        })
        .catch((e) => {
          if (!cancelled) setError(e.message);
        });
    return () => {
      cancelled = true;
    };
  }, [lastId, person.id]);
  const graph = useMemo(() => {
    const current = live || selected;
    if (!current) return [];
    const { points, metrics } = analyze(current.rows, current.source);
    if (live) {
      const delta = Math.max(0, live.elapsed - metrics.elapsed);
      for (const p of points) p.t += delta;
    }
    return points;
  }, [live, selected]);
  const open = async (r) => {
    try {
      const item = r.id === selected?.id ? selected : await api('t/session/' + r.id);
      if (item.person === person.id) {
        setReport(item);
        window.scrollTo(0, 0);
      }
    } catch (e) {
      if (e.code === 401) expire();
      else setError(e.message);
    }
  };
  const stats = live || records[0]?.metrics,
    has = !!person.expires;
  const point = graph.at(-1);
  if (report)
    return (
      <div className="deskReport">
        <Report desk item={report} alias={person.alias} close={() => setReport(null)} />
      </div>
    );
  return (
    <section className="personData">
      <div className="personHead">
        <div>
          <div className="heading">
            <h1>{person.alias}</h1>
            <span className={'availability ' + (live ? 'live' : has ? 'paired' : '')}>
              {live ? (
                <>
                  <i className="statusDot" />
                  {t('实时训练中', 'Live')}
                </>
              ) : has ? (
                t('已绑定', 'Paired')
              ) : person.pending ? (
                t('等待绑定', 'Invite pending')
              ) : (
                t('未绑定', 'Unpaired')
              )}
            </span>
          </div>
          <p className="muted">
            ID · {person.id.slice(0, 8)}{' '}
            {live
              ? '　' + t.side(live.side)
              : records.length
                ? '　' + t.date(records[0].started, true)
                : ''}
          </p>
        </div>
        <button className="simple manage" onClick={manage} data-test="manage">
          <Settings2 />
          {t('档案管理', 'Manage')}
        </button>
      </div>
      <div className="sourceSelect">
        <SourceSwitch
          source={view}
          change={setView}
          counts={{
            ble: detail.records.filter((r) => r.source === 'ble').length,
            demo: detail.records.filter((r) => r.source === 'demo').length,
          }}
        />
        {detail.live && view !== detail.live.source ? (
          <button className="textBtn" onClick={() => setView(detail.live.source)}>
            {detail.live.source === 'demo'
              ? t('查看模拟直播', 'View live demo')
              : t('查看设备直播', 'View live device')}
            <ArrowRight />
          </button>
        ) : (
          <span className="muted">
            {live
              ? t('更新于 ', 'Updated ') + t.time(live.seen)
              : stats
                ? t('最近一次', 'Latest session')
                : ''}
          </span>
        )}
      </div>
      {view === 'demo' && (
        <p className="demoInfo">
          {t('当前为模拟记录，已与设备训练分开。', 'Demo sessions are separate from device recordings.')}
        </p>
      )}
      <Notice code={error} />
      {!has && !records.length ? (
        <div className="deskEmpty">
          <Empty
            icon={Smartphone}
            title={
              person.pending ? t('等待手机确认', 'Waiting for phone') : t('等待绑定', 'Pair a phone')
            }
          >
            <p>
              {t(
                '在手机端进入「我的」，输入 8 位邀请码并确认共享。',
                'In Profile on the phone, enter the 8-digit invitation and confirm sharing.',
              )}
            </p>
            <button className="outline" onClick={invite}>
              {t('重新生成邀请码', 'Create a new code')}
            </button>
          </Empty>
        </div>
      ) : (
        <>
          <Metrics m={stats} blank={!stats} />
          <div className="liveChart">
            <Trace
              wide
              running={!!live}
              points={graph}
              title={live ? t('实时倾角', 'Live tilt') : t('最近一次倾角', 'Latest tilt')}
              empty={t('暂无此类训练数据', 'No matching session yet')}
            />
            {live && point && (
              <div className="reading">
                <b>
                  {t('合成倾角', 'Total tilt')} {fmt(point.angle, 1, '°')}
                </b>
                <span>
                  {t('左右', 'Roll')} {fmt(point.right, 1, '°')}
                </span>
                <span>
                  {t('前后', 'Pitch')} {fmt(point.forward, 1, '°')}
                </span>
                {point.contact && <b className="danger">{t('触限', 'Contact')}</b>}
              </div>
            )}
          </div>
          <SavedList records={records} open={open} />
          {records.length >= 2 && (
            <Comparison records={records.filter((x) => x.side === records[0].side)} />
          )}
        </>
      )}
    </section>
  );
}
const none = { records: [], live: null };
export function Desk() {
  const t = useT(),
    [auth, setAuth] = useState(null),
    [clinic, setClinic] = useState(''),
    [people, setPeople] = useState([]);
  const [id, pick] = useState(null),
    [view, change] = useState('ble'),
    [mode, setMode] = useState('all'),
    [detail, setDetail] = useState(none);
  const [modal, setModal] = useState(''),
    [error, setError] = useState(''),
    [refresh, update] = useState(0),
    [mobile, setMobile] = useState(false);
  const switched = useRef(false);
  const expire = useCallback(() => {
    setAuth(false);
    setPeople([]);
    pick(null);
    setDetail(none);
    setModal('');
    setMobile(false);
    setError('expired');
  }, []);
  const select = useCallback((k) => {
    pick(k);
    switched.current = false;
    setMobile(true);
  }, []);
  useEffect(() => {
    api('t/me')
      .then((r) => {
        setAuth(r.ok);
        setClinic(r.clinic);
      })
      .catch((e) => {
        setAuth(false);
        setError(e.message === 'setup' ? 'setup' : 'offline');
      });
  }, []);
  useEffect(() => {
    if (!auth) return;
    let done = false,
      timer;
    async function poll() {
      try {
        const [{ patients, clinic }, res] = await Promise.all([
          api('t/users'),
          id ? api('t/person/' + id) : Promise.resolve(none),
        ]);
        if (done) return;
        setPeople(patients);
        setClinic(clinic);
        setError('');
        setDetail(res);
        const current = patients.find((p) => p.id === id);
        if (!current && patients.length) {
          pick(patients[0].id);
          switched.current = false;
        }
        if (current && (!switched.current || mode === 'live'))
          change(res.live?.source || (current.count ? 'ble' : current.demos ? 'demo' : 'ble'));
      } catch (e) {
        if (done) return;
        if (e.code === 401) return expire();
        if (e.code === 404) {
          pick(null);
          setDetail(none);
        } else {
          setError(e.message);
          setDetail((r) => ({ ...r, live: null }));
          setPeople((people) => people.map((p) => ({ ...p, live: null })));
        }
      } finally {
        if (!done) timer = setTimeout(poll, document.hidden ? 5500 : 1400);
      }
    }
    poll();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [id, auth, refresh, expire, mode]);
  const person = people.find((p) => p.id === id),
    watch = mode === 'live';
  useEffect(() => {
    if (watch && !person?.live) {
      const first = people.find((p) => p.live);
      if (first) {
        pick(first.id);
        switched.current = false;
      }
    }
  }, [watch, people, person]);
  const logout = async () => {
    try {
      await api('t/logout', {});
      expire();
      setError('');
    } catch (e) {
      setError(e.message);
    }
  };
  if (auth === null)
    return (
      <div className="desktop">
        <Top desk />
      </div>
    );
  if (!auth)
    return (
      <Login
        clinic={clinic}
        initial={error}
        login={() => {
          setAuth(true);
          setError('');
        }}
      />
    );
  return (
    <div className="desktop">
      <Top
        desk
        extra={
          <>
            <span className="clinicName">{clinic}</span>
            <a className="icon" href="/qr" target="_blank" rel="noopener"
               aria-label={t('公开训练入口二维码', 'Public training QR code')}
               title={t('公开训练入口二维码', 'Public training QR code')}>
              <QrCode />
            </a>
            <button
              className="icon"
              aria-label={t('退出登录', 'Sign out')}
              title={t('退出登录', 'Sign out')}
              data-test="logout"
              onClick={logout}
            >
              <LogOut size={18} />
            </button>
          </>
        }
      />
      <nav className="tabs">
        <button
          data-test="all"
          aria-pressed={!watch}
          onClick={() => {
            setMode('all');
            setMobile(false);
          }}
        >
          {t('训练者管理', 'Participants')}
        </button>
        <button
          data-test="live"
          aria-pressed={watch}
          onClick={() => {
            setMode('live');
            setMobile(false);
            const p = people.find((p) => p.live);
            if (p) {
              pick(p.id);
              switched.current = false;
            }
          }}
        >
          {t('实时监测', 'Live monitor')} <span>{people.filter((x) => x.live).length}</span>
        </button>
        <a href="/?mode=device" target="_blank" rel="noopener">
          <Smartphone size={17} />
          {t('打开训练端', 'Training app')}
        </a>
      </nav>
      <Notice code={error} />
      <div className={'deskBody' + (mobile && person ? ' mobileDetail' : '')}>
        <PersonList
          people={people}
          selected={id}
          pick={select}
          create={() => setModal('new')}
          watch={watch}
        />
        <main className="workspaceMain">
          <div className="mobileBack">
            <Back onClick={() => setMobile(false)}>{t('训练者列表', 'Participants')}</Back>
          </div>
          {person && (!watch || person.live) ? (
            <Detail
              key={id}
              person={person}
              detail={detail.id === id ? detail : none}
              view={view}
              setView={(v) => {
                switched.current = true;
                if (watch && v !== detail.live?.source) setMode('all');
                change(v);
              }}
              manage={() => setModal('manage')}
              invite={() => setModal('reinvite')}
              expire={expire}
            />
          ) : (
            <div className="welcome">
              <Empty
                icon={watch ? SquareActivity : UserRoundPlus}
                title={
                  watch
                    ? t('没有正在训练的设备', 'No live sessions')
                    : t('邀请首位训练者', 'Invite your first participant')
                }
              >
                <p>
                  {watch
                    ? t(
                        '手机端开始训练后，这里会显示实时记录。',
                        'Live sessions appear here when training starts.',
                      )
                    : t(
                        '生成一次性邀请码。训练者确认共享后，就能查看实时倾角和每次训练报告。',
                        'Create a single-use code. After pairing, you can view live tilt and individual session reports.',
                      )}
                </p>
                {!watch && (
                  <button className="outline" onClick={() => setModal('new')}>
                    <Plus />
                    {t('新建邀请', 'Create invitation')}
                  </button>
                )}
              </Empty>
            </div>
          )}
        </main>
      </div>
      {['new', 'reinvite'].includes(modal) && (
        <Invite
          person={modal === 'reinvite' ? person : null}
          onCreated={(k) => {
            setMode('all');
            select(k);
            update((v) => v + 1);
          }}
          close={() => setModal('')}
        />
      )}
      {modal === 'manage' && person && (
        <Manage
          person={person}
          close={() => setModal('')}
          invite={() => setModal('reinvite')}
          updated={(deleted) => {
            if (deleted) {
              pick(null);
              setMobile(false);
            }
            update((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
