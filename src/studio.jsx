import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Smartphone } from 'lucide-react';
import { Back, Top, Metrics, useT } from './common.jsx';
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

export function Studio() {
  const t = useT();
  const [index, select] = useState(0);
  const [now] = useState(Date.now);
  const [report, showReport] = useState(null);
  const [progress, compare] = useState(false);
  const [list, showList] = useState(false);
  const roster = people.map(p => ({ ...p, alias: t(p.cn, p.en) }));
  const person = roster[index];
  const records = useMemo(() => Array.from({length: 6}, (_, i) =>
    session(people[index], i + 1, now)), [index, now]);
  function navigate(next, item = null) {
    compare(next);
    showReport(item);
    showList(false);
    window.scrollTo(0, 0);
  }
  return (
    <div className="desktop studio">
      <Top desk extra={<span className="studioLabel">{t('模拟演示', 'Simulation')}</span>} />
      <nav className="tabs">
        <button data-test="monitor" aria-pressed={!progress && !report} onClick={() => navigate(false)}>
          {t('实时监测', 'Live monitor')}
        </button>
        <button data-test="progress" aria-pressed={progress && !report} onClick={() => navigate(true)}>
          {t('训练进度', 'Progress')}
        </button>
        <a href="/orbit" target="_blank" rel="noopener"><Smartphone />{t('打开训练端', 'Training app')}</a>
      </nav>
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
              <Report desk item={report} alias={person.alias} close={() => navigate(progress)} />
            </div>
          ) : (
            <section className="personData" key={index}>
              {progress ? <>
                <Profile person={person} />
                <Comparison records={records} />
              </> : <Playback person={person} />}
              <SavedList records={records} open={item => navigate(progress, item)} />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
