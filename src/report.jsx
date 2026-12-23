import React, { useMemo, useState } from 'react';
import { Download, Printer, Trash2, FileCheck2, Save, ArrowRight } from 'lucide-react';
import {
  useT,
  fmt,
  clock,
  Wordmark,
  Metrics,
  Source,
  RecordStatus,
  Segment,
  Back,
  Empty,
  RecordRow,
  Dialog,
  SourceSwitch,
  Notice,
} from './common.jsx';
import { Trace, Trend } from './charts.jsx';
import { showcase } from './mode.mjs';
import { analyze } from '../shared/telemetry.mjs';

function download(name, rows) {
  const content =
    '\ufeff' +
    rows
      .map((row) =>
        row
          .map((v) => {
            const safe = String(v ?? '').replace(/"/g, '""');
            return '"' + safe + '"';
          })
          .join(','),
      )
      .join('\r\n');
  const file = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = file;
  a.download = 'AnkleScope-' + name + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(file), 30000);
}
function exportRaw(t, item, points) {
  const header = t(
    [
      '记录ID',
      '来源',
      '侧别',
      '开始时间UTC',
      '有效时间ms',
      '帧号',
      '设备时间ms',
      '右正度',
      '前正度',
      '合成度',
      '触点可用',
      '原始触限',
      '确认触限',
      '回中ms',
      '电量%',
      '分段起点',
      '数据中断或分段',
      '标志位',
    ],
    [
      'session_id',
      'source',
      'side',
      'start_utc',
      'elapsed_ms',
      'seq',
      'device_ms',
      'right_deg',
      'forward_deg',
      'tilt_deg',
      'limit_available',
      'raw_contact',
      'contact_event',
      'return_ms',
      'battery_pct',
      'segment_start',
      'gap_or_segment',
      'flags',
    ],
  );
  const rows = points.map((p, i) => {
    const [seq, ms, , , flag, , first] = item.rows[i];
    return [
      item.id,
      item.source,
      item.side,
      new Date(item.started).toISOString(),
      p.t,
      seq,
      ms,
      p.right,
      p.forward,
      p.angle.toFixed(3),
      +p.limit,
      p.limit ? +p.contact : null,
      p.limit ? +p.hit : null,
      p.returnMs,
      p.battery,
      first,
      +p.cut,
      flag,
    ];
  });
  download(item.source + '-' + item.id.slice(0, 8), [header, ...rows]);
}
export function exportList(t, items) {
  const header = t(
    [
      '记录ID',
      '来源',
      '侧别',
      '开始时间UTC',
      '有效时间ms',
      '触限次数',
      '完成回中',
      '平均回中ms',
      '峰值度',
      '均值度',
      '样本',
      '缺帧',
      '中断',
    ],
    [
      'session_id',
      'source',
      'side',
      'start_utc',
      'elapsed_ms',
      'contacts',
      'returns',
      'mean_return_ms',
      'peak_deg',
      'mean_deg',
      'samples',
      'missing',
      'gaps',
    ],
  );
  const rows = items.map(({ id, started, source, side, metrics: m }) => [
    id,
    source,
    side,
    new Date(started).toISOString(),
    m.elapsed,
    m.hits,
    m.recovered,
    m.avg == null ? '' : Math.round(m.avg),
    m.peak.toFixed(3),
    m.mean.toFixed(3),
    m.count,
    m.missing,
    m.breaks,
  ]);
  download(items[0].source + '-sessions', [header, ...rows]);
}
export function Comparison({ records }) {
  const t = useT(),
    [field, setField] = useState('avg');
  if (records.length < 2)
    return (
      <p className="sub">
        {t(
          '同一侧、同一来源的两次完整记录可进行对比。',
          'Complete two sessions for the same side and source to compare.',
        )}
      </p>
    );
  const fmtValue = (n) =>
    n == null ? '—' : field === 'avg' ? fmt(n / 1000, 2, ' s') : field === 'elapsed' ? clock(n) : n;
  const cur = records[0].metrics[field],
    prev = records[1].metrics[field];
  return (
    <section className="comparison">
      <div className="sectionTitle">
        <h3>{t('训练对比', 'Progress')}</h3>
        <span>{t.side(records[0].side)}</span>
      </div>
      <Segment
        options={[
          ['avg', t('平均回中', 'Avg. return')],
          ['hits', t('触限次数', 'Contacts')],
          ['elapsed', t('训练时长', 'Duration')],
        ]}
        value={field}
        onChange={setField}
      />
      <div className="changes">
        <span>
          {t('上次', 'Previous')} <b>{fmtValue(prev)}</b>
        </span>
        <ArrowRight size={18} />
        <span>
          {t('最近', 'Latest')} <b>{fmtValue(cur)}</b>
        </span>
      </div>
      <Trend records={records} field={field} />
    </section>
  );
}
export function Guidance() {
  const t = useT();
  return (
    <div className="guidance">
      <p>
        {t(
          '左右向右为正，前后向前为正。合成倾角来自装置姿态，非人体踝关节角度。',
          'Right and forward are positive. Total tilt describes the device, not anatomical ankle motion.',
        )}
      </p>
      <p>
        {t(
          '触限由触点信号确认。回中从触点释放起算，到首次进入 0.5° 内且持续 0.2 秒。未完成的回中不计入均值。',
          'Contacts use the device switch. Return time runs from release to the first entry within 0.5° held for 0.2 s. Incomplete returns are excluded.',
        )}
      </p>
      <p>
        {t(
          '缺失数据用横线表示。条件和训练时长不同会影响对比。仅作工程记录，不能据此判断康复效果。',
          'A dash means unavailable. Compare like sessions of similar duration. These engineering measurements do not establish clinical recovery.',
        )}
      </p>
    </div>
  );
}
export function Report({ item, binding, close, remove, rescue, desk = false, alias, studio = false }) {
  const t = useT(),
    [confirm, setConfirm] = useState(false),
    [issue, setIssue] = useState('');
  const attempt = async (callback) => {
    try {
      await callback();
    } catch (e) {
      setConfirm(false);
      setIssue(e.message === 'busy' ? 'busy' : 'storage');
    }
  };
  const { points, metrics: m } = useMemo(() => analyze(item.rows, item.source), [item]);
  const cells = [
    [t('峰值倾角', 'Peak tilt'), fmt(m.peak, 2, '°')],
    [t('平均倾角', 'Mean tilt'), fmt(m.mean, 2, '°')],
    [t('有效回中', 'Returns'), m.measured ? m.recovered : '—'],
    [t('最近回中', 'Last return'), fmt(m.lastReturn == null ? null : m.lastReturn / 1000, 2, ' s')],
    [t('有效样本', 'Samples'), m.count],
    [t('缺帧 / 中断', 'Lost / gaps'), m.missing + ' / ' + m.breaks],
  ];
  return (
    <article className="report">
      <div className="printBrand">
        <Wordmark />
      </div>
      <div className="sectionTitle reportNav noPrint">
        <Back onClick={close}>{t('返回', 'Back')}</Back>
        {!desk && <RecordStatus item={item} binding={binding} />}
      </div>
      <div className="reportTitle">
        <h2>{t('训练报告', 'Session report')}</h2>
        {!studio && <Source source={item.source} />}
      </div>
      <p className="sub">
        {alias && <b>{alias} · </b>}
        {t.date(item.started, true)} · {t.side(item.side)} · {showcase || studio ? 'Orbit R4-01' : 'R4'}
      </p>
      {item.source === 'demo' && (
        <p className="demoInfo">
          {t('模拟数据，仅用于体验。', 'Simulated data for demonstration only.')}
        </p>
      )}
      <Metrics m={m} />
      <Trace points={points} wide />
      <div className="stats">
        {cells.map(([key, val]) => (
          <div key={key}>
            <span>{key}</span>
            <b>{val}</b>
          </div>
        ))}
      </div>
      {m.measured < m.count && (
        <p className="sub">
          {m.measured
            ? t(
                '部分时段缺少触点数据，次数仅覆盖有效片段。',
                'Contact counts cover only the monitored intervals.',
              )
            : t(
                '本次无触点数据，触限与回中不可用。',
                'No switch data. Contact and return metrics are unavailable.',
              )}
        </p>
      )}
      <div className="reportBtns noPrint">
        <button className="secondary" data-test="raw" onClick={() => exportRaw(t, item, points)}>
          <Download />
          {t('导出 CSV', 'Export CSV')}
        </button>
        <button className="primary" data-test="print" onClick={() => window.print()}>
          <Printer />
          {t('打印 / PDF', 'Print / PDF')}
        </button>
      </div>
      <Notice code={issue} />
      {item.draft && (
        <button className="primary fill noPrint" onClick={() => attempt(rescue)}>
          <Save />
          {t('保存已恢复的训练', 'Save recovered session')}
        </button>
      )}
      {(m.hits || 0) > m.recovered && (
        <p className="note">
          {t('未计入平均值的触限', 'Contacts excluded from average')} · {m.hits - m.recovered}{' '}
          {t('次。回中未完成或数据不连续。', '(incomplete return or interrupted data).')}
        </p>
      )}
      <Guidance />
      <small className="reportId">R4 V1 · {item.id}</small>
      {!desk && (
        <button className="textBtn danger noPrint" onClick={() => setConfirm(true)}>
          <Trash2 />
          {t('删除本机记录', 'Delete local copy')}
        </button>
      )}
      {confirm && (
        <Dialog title={t('删除本机记录？', 'Delete local copy?')} close={() => setConfirm(false)}>
          <p>
            {t(
              '删除后无法恢复。已同步到康复师端的副本会保留。',
              'This cannot be undone. A synced copy remains in the therapist workspace.',
            )}
          </p>
          <button className="primary fill" onClick={() => attempt(remove)}>
            {t('确认删除', 'Delete')}
          </button>
        </Dialog>
      )}
    </article>
  );
}
export function History({ state, source, change, open, train }) {
  const t = useT(),
    [side, setSide] = useState('all');
  const bySource = state.records.filter((r) => r.source === source);
  const filtered = bySource.filter((x) => side === 'all' || x.side === side);
  const finished = filtered.filter((x) => !x.draft);
  return (
    <section className="page history">
      <div className="sectionTitle">
        <h1>{t('训练记录', 'Sessions')}</h1>
        <button className="simple" disabled={!finished.length} onClick={() => exportList(t, finished)}>
          <Download size={15} /> CSV
        </button>
      </div>
      {!showcase && <SourceSwitch
        source={source}
        change={change}
        counts={{
          ble: state.records.filter((x) => x.source === 'ble').length,
          demo: state.records.filter((x) => x.source === 'demo').length,
        }}
      />}
      <div className="sideFilter">
        {['all', 'R', 'L'].map((s) => (
          <button key={s} aria-pressed={s === side} onClick={() => setSide(s)}>
            {s === 'all' ? t('全部', 'All') : t.side(s)}
          </button>
        ))}
      </div>
      {!filtered.length ? (
        <Empty
          icon={FileCheck2}
          title={
            source === 'ble'
              ? t('暂无设备记录', 'No device sessions')
              : t('暂无模拟记录', 'No demo sessions')
          }
        >
          <p>
            {t(
              '训练结束后，报告和双轴曲线会保存在这里。',
              'Your report and two-axis trace will appear here after training.',
            )}
          </p>
          <button className="secondary" onClick={train}>
            {t('返回训练', 'Back to training')}
          </button>
        </Empty>
      ) : (
        <>
          {finished.length > 0 && (
            <Comparison records={finished.filter((x) => x.side === finished[0].side)} />
          )}
          <h3 className="spaceAbove">{t('单次报告', 'Session reports')}</h3>
          {filtered.map((x) => (
            <RecordRow key={x.id} item={x} binding={state.link?.binding} open={open} />
          ))}
        </>
      )}
    </section>
  );
}
