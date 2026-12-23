import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Smartphone } from 'lucide-react';
import { InviteQR } from './invite.jsx';
import { connectRoom, decoder } from './relay.mjs';
import { Back, Top, Metrics, useT, Dialog } from './common.jsx';
import { PersonList, SavedList } from './desk.jsx';
import { Report, Comparison } from './report.jsx';
import { Gauge, Trace } from './charts.jsx';
import { simulatedFrame } from './demo.mjs';
import { decode, ingest, metrics, newState, validateSession } from '../shared/telemetry.mjs';

const people = [
  ['林予安', 'Avery Lin', 'AL', 'R'],
  ['陈子航', 'Leo Chen', 'LC', 'L'],
  ['许知夏', 'Zoe Xu', 'ZX', 'R'],
  ['周以辰', 'Evan Zhou', 'EZ', 'L'],
  ['唐可欣', 'Mia Tang', 'MT', 'L'],
  ['吴亦宁', 'Noah Wu', 'NW', 'R'],
].map(([cn, en, initials, side], index) => ({
  id: 'AS-' + (1048 - index * 7), index, cn, en, initials, side,
}));

// Everything stays in memory. Use the same R4 frames and metric calculations as the phone.
function session(person, age, now) {
  const k = person.index;
  const started = now - (age * 2 - 1) * 86400000 - (k * 37 + age * 13) * 60000;
  const duration = 120 + (k * 13 + age * 17) % 43;
  const profile = {
    rotation: k * 0.82 + age * 0.28,
    pace: 1.08 - age * 0.054 - k * 0.023,
    scale: 0.91 + age * 0.018 + (k % 3) * 0.009,
  };
  const rows = Array.from({length: duration * 25 + 1}, (_, n) => decode(simulatedFrame(n, profile)));
  const item = {
    id: 'de' + (100000 + k * 100 + age) + '-0000-4000-8000-000000000004',
    started, finished: started + duration * 1000, source: 'demo', side: person.side, rows,
  };
  return { ...item, metrics: validateSession(item, now) };
}

function buildPlayback(index) {
  const profile = { rotation: index * 1.15, pace: 1 - index * 0.035, scale: 1 - index * 0.02 };
  const state = newState();
  const points = [], stats = [];
  for (let n = 0; n <= 25 * 180; n++) {
    points.push(ingest(state, decode(simulatedFrame(n, profile))));
    stats.push(metrics(state));
  }
  return { points, stats };
}

function Playback({ person }) {
  const t = useT();
  const { points, stats } = useMemo(() => buildPlayback(person.index), [person.index]);
  // Start with a populated 12-second window. Replay from zero for a clean take.
  const [frame, seek] = useState(405);
  const [playing, play] = useState(true);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek(n => (n + 1) % points.length), 40);
    return () => clearInterval(timer);
  }, [playing, points]);
  return (
    <>
      <Profile person={person}>
        <div className="transport">
          <button data-test="replay" className="simple" onClick={() => { seek(0); play(true); }}>
            <RotateCcw />{t('重播', 'Replay')}
          </button>
          <button data-test="playback" className="primary" onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}{playing ? t('暂停', 'Pause') : t('继续', 'Resume')}
          </button>
        </div>
      </Profile>
      <Metrics m={stats[frame]} />
      <div className="liveChart studioChart">
        <Gauge data={points[frame]} />
        <Trace wide running points={points.slice(Math.max(0, frame - 300), frame + 1)}
          title={t('实时倾角', 'Live tilt')} />
      </div>
    </>
  );
}

function Profile({ person, children }) {
  const t = useT();
  return (
    <div className="personHead">
      <div>
        <div className="heading"><h1>{person.alias}</h1></div>
        <p className="muted">{person.id}　·　{t.side(person.side)}　·　Orbit R4-01</p>
      </div>
      {children}
    </div>
  );
}

function LinkedPlayback({ person, current, status }) {
  const t = useT();
  const label = {
    run: t('训练中', 'Training'), paused: t('已暂停', 'Paused'),
    done: t('训练完成', 'Completed'), idle: t('等待手机开始', 'Ready to start'),
  };
  const points = current?.points || [];
  return <>
    <Profile person={{...person, side: current?.side || person.side}}>
      <span className={'availability' + (status === 'ready' ? ' live' : '')}
        data-test="remote" data-phase={status === 'ready' ? current?.phase || 'idle' : status}>
        {status === 'ready' && <i className="statusDot" />}
        {status === 'ready' ? label[current?.phase || 'idle']
          : status === 'ended' ? t('连接已结束', 'Link ended') : t('等待手机连接', 'Waiting for phone')}
      </span>
    </Profile>
    <Metrics m={current?.metrics} blank={!points.length} />
    <div className="liveChart studioChart">
      <Gauge data={points.at(-1)} />
      <Trace wide running points={points} title={t('实时倾角', 'Live tilt')}
        empty={t('在手机端开始训练', 'Start training on your phone')} />
    </div>
  </>;
}

const autoLink = location.pathname === '/therapist/link' || new URLSearchParams(location.search).get('link') === '1';
const newRoom = () => crypto.randomUUID().replaceAll('-', '');

export function Studio() {
  const t = useT();
  const [index, select] = useState(0);
  const [now] = useState(Date.now);
  const [report, showReport] = useState(null);
  const [progress, compare] = useState(false);
  const [list, showList] = useState(false);
  const [room, setRoom] = useState(() => autoLink ? newRoom() : '');
  const [dialog, toggle] = useState(autoLink);
  const [status, setStatus] = useState('');
  const [linkedIndex, bind] = useState(0);
  const [current, display] = useState(null);
  const [saved, store] = useState([]);
  const link = location.origin + '/orbit/link#studio=' + room;
  const linked = !!room && linkedIndex === index;
  useEffect(() => {
    if (!room) return;
    const read = decoder();
    let last;
    const channel = connectRoom(room, 'desk', state => {
      setStatus(state);
      if (state === 'ready') toggle(false);
    }, packet => {
      if (last && last.id === packet.id && last.phase === packet.phase && last.count === packet.count) return;
      const result = read(packet);
      if (packet.id !== last?.id && packet.id) {
        select(linkedIndex);
        navigate(false);
      }
      last = packet;
      display(result);
      if (packet.phase === 'done') {
        const { id, started, finished, side, rows, metrics, source } = result;
        store(old => [{ id, started, finished, side, rows, metrics, source, index: linkedIndex },
          ...old.filter(r => r.id !== id)].slice(0, 10));
      }
    });
    return () => channel.close();
  }, [room, linkedIndex]);
  function pair() {
    if (room && status !== 'ended') select(linkedIndex);
    navigate(false);
    if (!room || status === 'ended') {
      display(null);
      setStatus('connecting');
      bind(index);
      setRoom(newRoom());
    }
    toggle(true);
  }
  function disconnect() {
    setRoom('');
    display(null);
    setStatus('');
    toggle(false);
    history.replaceState(null, '', '/therapist');
  }
  const roster = people.map(p => ({ ...p, alias: t(p.cn, p.en) }));
  const person = roster[index];
  const historyRows = useMemo(() => Array.from({length: 6}, (_, i) =>
    session(people[index], i + 1, now)), [index, now]);
  const records = useMemo(() => [...saved.filter(r => r.index === index), ...historyRows], [saved, historyRows, index]);
  function navigate(next, item = null) {
    compare(next);
    showReport(item);
    showList(false);
    window.scrollTo(0, 0);
  }
  return (
    <div className="desktop studio">
      <Top desk />
      <nav className="tabs">
        <button data-test="monitor" aria-pressed={!progress && !report} onClick={() => navigate(false)}>
          {t('实时监测', 'Live monitor')}
        </button>
        <button data-test="progress" aria-pressed={progress && !report} onClick={() => navigate(true)}>
          {t('训练进度', 'Progress')}
        </button>
        <button className="pairStudio" onClick={pair} data-test="pair-studio">
          <Smartphone />
          {status === 'ready' ? t('手机已联动', 'Phone linked') : t('联动手机', 'Link phone')}
        </button>
      </nav>
      {dialog && <Dialog title={t('联动手机', 'Link phone')} close={() => {
        if (status === 'ready' || current) toggle(false);
        else disconnect();
      }}>
        <div className="studioConnect">
          <b>{roster[linkedIndex].alias} · Orbit R4-01</b>
          {status === 'ready' ? <p>{t('已连接，在手机上控制训练。', 'Linked. Control training on the phone.')}</p>
            : status === 'ended' ? <button className="primary fill" onClick={pair}>{t('重新配对','Pair again')}</button>
            : <>
              <InviteQR link={link} />
              <p>{status === 'offline' ? t('连接中断，正在重试…','Reconnecting…')
                : t('扫码后点击「开始训练」，电脑将同步显示模拟训练。请保持两端页面打开。', 'Scan and tap Start training. Keep both pages open during the simulation.')}</p>
              <a data-test="room-link" href={link} target="_blank" rel="noopener">{t('在新窗口打开训练端', 'Open training in a new window')}</a>
            </>}
          <button className="simple" data-test="unlink-studio" onClick={disconnect}>
            {t('结束联动', 'End link')}
          </button>
        </div>
      </Dialog>}
      <div className={'deskBody' + (list ? '' : ' mobileDetail')}>
        <PersonList people={roster} selected={person.id} pick={id => {
          select(roster.findIndex(p => p.id === id));
          navigate(progress);
        }} />
        <main className="workspaceMain">
          {!report && <div className="mobileBack">
            <Back onClick={() => showList(true)}>{t('训练者列表', 'Participants')}</Back>
          </div>}
          {report ? (
            <div className="deskReport">
              <Report desk studio item={report} alias={person.alias} close={() => navigate(progress)} />
            </div>
          ) : (
            <section className="personData" key={index}>
              {progress ? <>
                <Profile person={{...person, side: records[0].side}} />
                <Comparison records={records.filter(r => r.side === records[0].side)} />
              </> : linked ? <LinkedPlayback person={person} current={current} status={status} />
                : <Playback person={person} />}
              <SavedList records={records} open={item => navigate(progress, item)} />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
