import React, { memo, useEffect, useRef, useState, useMemo } from 'react';
import { useT, fmt, clock } from './common.jsx';
import { mount } from './heel.mjs';
const radians = Math.PI / 180;
const pose = (radius, angle) => [
  180 + Math.sin(angle * radians) * radius,
  162 - Math.cos(angle * radians) * radius,
];
const arc = (radius, a, b) =>
  'M' +
  pose(radius, a).join(' ') +
  ' A' +
  radius +
  ' ' +
  radius +
  ' 0 0 ' +
  (a < b ? 1 : 0) +
  ' ' +
  pose(radius, b).join(' ');
const marks = Array.from({ length: 61 }, (_, i) => {
  const a = (i - 30) * 2.8,
    big = i % 10 === 0,
    mid = i % 5 === 0;
  const [x1, y1] = pose(140, a),
    [x2, y2] = pose(big ? 127 : mid ? 131 : 135, a),
    [x, y] = pose(156, a);
  return (
    <g key={i}>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={big ? '#191c23' : mid ? '#565d68' : '#9fa5af'}
        strokeWidth={big ? 1.9 : 1.1}
      />
      {big && (
        <text x={x} y={y + 4} textAnchor="middle" fontSize="12.8" fontWeight="600">
          {(i === 30 ? '' : i > 30 ? '+' : '−') + Math.abs((i - 30) / 5)}°
        </text>
      )}
    </g>
  );
});
const Model = memo(function Model({ right, forward }) {
  const el = useRef(),
    stage = useRef(),
    values = useRef([right, forward]),
    [visible, show] = useState(false);
  useEffect(() => {
    const canvas = el.current;
    let disposed = false;
    const loss = (e) => {
      e.preventDefault();
      show(false);
      stage.current = null;
    };
    function setup() {
      mount(canvas)
        .then((h) => {
          if (disposed) {
            h?.dispose();
            return;
          }
          if (h) {
            stage.current = h;
            h.draw(...values.current);
            show(true);
          }
        })
        .catch(() => show(false));
    }
    setup();
    canvas.addEventListener('webglcontextlost', loss);
    canvas.addEventListener('webglcontextrestored', setup);
    return () => {
      disposed = true;
      canvas.removeEventListener('webglcontextlost', loss);
      canvas.removeEventListener('webglcontextrestored', setup);
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  useEffect(() => {
    values.current = [right, forward];
    stage.current?.draw(right, forward);
  }, [right, forward]);
  return (
    <div className="heel">
      <img alt="" hidden={visible} src="/heel.webp" />
      <canvas
        aria-hidden="true"
        ref={el}
        width="588"
        height="392"
        style={{ visibility: visible ? 'visible' : 'hidden' }}
      />
    </div>
  );
});
export function Gauge({ data }) {
  const t = useT(),
    right = data?.right ?? 0,
    forward = data?.forward ?? 0;
  const a = Math.max(-84, Math.min(84, right * 14));
  const signed = (x) =>
    !data ? '—' : Math.abs(x) < 0.05 ? '0.0°' : (x > 0 ? '+' : '') + fmt(x, 1, '°');
  return (
    <section className="gauge">
      <div className="dial">
        <svg viewBox="0 -3 360 166" aria-label={t('左右倾角刻度', 'Roll scale')}>
          {marks}
          {data && (
            <>
              <path d={arc(129, 0, a)} stroke="#e6001a" fill="none" strokeWidth="6" />
              <line
                x1={pose(116, a)[0]}
                y1={pose(116, a)[1]}
                x2={pose(142, a)[0]}
                y2={pose(142, a)[1]}
                stroke="#e6001a"
                strokeWidth="3"
              />
            </>
          )}
        </svg>
        <Model right={right} forward={forward} />
        {data?.contact && <b className="contact">{t('触限', 'Contact')}</b>}
      </div>
      <div className="angle">
        <strong data-test="angle">
          {data ? (
            <>
              {fmt(data.angle, 1)}
              <sup>°</sup>
            </>
          ) : (
            <span className="idleAngle">—</span>
          )}
        </strong>
        <small>{t('合成倾角', 'Total tilt')}</small>
      </div>
      <div className="axes">
        <span>
          {t('左右', 'Roll')}
          <b data-test="roll">{signed(right)}</b>
        </span>
        <span>
          {t('前后', 'Pitch')}
          <b data-test="pitch">{signed(forward)}</b>
        </span>
      </div>
    </section>
  );
}
function useWidth(initial = 345) {
  const ref = useRef(null),
    [w, set] = useState(initial);
  useEffect(() => {
    const obs = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0) set(Math.round(e.contentRect.width));
    });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, w];
}
const thin = (arr, limit) => {
  if (arr.length <= limit) return arr;
  const step = Math.ceil(arr.length / (limit / 5)),
    result = [];
  for (let i = 0; i < arr.length; i += step) {
    let left = i,
      right = i,
      back = i,
      front = i;
    const idx = new Set([i]);
    for (let j = i; j < Math.min(i + step, arr.length); j++) {
      const p = arr[j];
      if (p.cut || p.hit || p.returnMs !== null) idx.add(j);
      if (p.right < arr[left].right) left = j;
      if (p.right > arr[right].right) right = j;
      if (p.forward < arr[back].forward) back = j;
      if (p.forward > arr[front].forward) front = j;
    }
    [left, right, back, front].forEach((n) => idx.add(n));
    for (const n of [...idx].sort((a, b) => a - b)) result.push(arr[n]);
  }
  if (result.at(-1) !== arr.at(-1)) result.push(arr.at(-1));
  return result;
};
export function Trace({ points = [], running = false, wide = false, empty, title }) {
  const t = useT(),
    [ref, w] = useWidth(wide ? 780 : 345);
  const [vh, setH] = useState(() => window.innerHeight);
  useEffect(() => {
    const resize = () => setH(window.innerHeight);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const h = wide ? (w < 480 ? 156 : 209) : Math.max(70, Math.min(128, w * 0.289, vh * 0.128));
  const len = points.at(-1)?.t || 0,
    short = running || !points.length;
  const end = short ? Math.max(12000, len) : Math.max(200, len),
    start = short ? end - 12000 : 0;
  const series = useMemo(
    () =>
      thin(
        points.filter((p) => p.t >= start),
        w * 3,
      ),
    [points, w, start],
  );
  const range = Math.max(
    6,
    Math.ceil(series.reduce((m, p) => Math.max(m, Math.abs(p.right), Math.abs(p.forward)), 0) / 2) * 2,
  );
  const l = 32,
    r = w - 9,
    top = 10,
    bottom = h - 22;
  const x = (n) => l + ((n - start) / (end - start)) * (r - l),
    y = (n) => top + ((range - n) / (2 * range)) * (bottom - top);
  const path = (key) =>
    series
      .map((p, i) => (p.cut || !i ? 'M' : 'L') + x(p.t).toFixed(1) + ' ' + y(p[key]).toFixed(1))
      .join(' ');
  const unit = (n) =>
    end < 1000 && !short
      ? fmt(n / 1000, 2, 's')
      : end < 10000 && !short
        ? fmt(n / 1000, 1, 's')
        : end < 60000
          ? Math.round(n / 1000) + 's'
          : clock(n);
  const ticks = wide && w > 550 ? 6 : end < 4000 ? 2 : 4;
  return (
    <div className={'trace' + (wide ? ' wide' : '')} ref={ref}>
      <div className="traceHead">
        <b>{title || (running ? t('实时倾角', 'Live tilt') : t('训练曲线', 'Tilt history'))}</b>
        <div className="legend">
          <span>{t('左右', 'Roll')}</span>
          <span>{t('前后', 'Pitch')}</span>
          <span>{t('触限', 'Contact')}</span>
        </div>
      </div>
      <svg
        viewBox={'0 0 ' + w + ' ' + h}
        role="img"
        aria-label={t('双轴倾角随时间变化', 'Roll and pitch over time')}
      >
        {(wide ? [range, range / 2, 0, -range / 2, -range] : [range, 0, -range]).map((n) => (
          <g key={n}>
            <line x1={l} x2={r} y1={y(n)} y2={y(n)} stroke={n === 0 ? '#c7cbd1' : '#e3e5e8'} />
            <text x={l - 7} y={y(n) + 4} textAnchor="end">
              {n > 0 ? '+' : ''}
              {n}°
            </text>
          </g>
        ))}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const n = start + ((end - start) * i) / ticks;
          return (
            <g key={i}>
              <text x={x(n)} y={h - 3} textAnchor={i === ticks ? 'end' : !i ? 'start' : 'middle'}>
                {unit(n)}
              </text>
            </g>
          );
        })}
        {series.length > 0 && (
          <>
            <path
              d={path('forward')}
              stroke="#242831"
              strokeWidth={wide ? 2.1 : 1.8}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={path('right')}
              stroke="#e90820"
              strokeWidth={wide ? 2.25 : 2}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {series.map((p, i) =>
              p.hit ? (
                <circle
                  key={i}
                  cx={x(p.t)}
                  cy={y(p.right)}
                  r={wide ? 4.1 : 3.4}
                  fill="white"
                  stroke="#e90820"
                  strokeWidth="1.8"
                />
              ) : null,
            )}
            {running &&
              [0, 1].map((i) => (
                <circle
                  key={i}
                  cx={x(series.at(-1).t)}
                  cy={y(i ? series.at(-1).right : series.at(-1).forward)}
                  r="3.5"
                  fill={i ? '#e90820' : '#242831'}
                  stroke="#fff"
                  strokeWidth="1"
                />
              ))}
          </>
        )}
      </svg>
      {!series.length && (
        <div className="emptyplot">
          {empty || t('开始记录后显示曲线', 'Start a session to see the trace')}
        </div>
      )}
    </div>
  );
}
export function Trend({ records, field }) {
  const t = useT(),
    [ref, w] = useWidth(),
    h = 146;
  const list = records.slice(0, 8).reverse();
  const data = list.map((x) =>
    x.metrics[field] == null
      ? null
      : field === 'avg'
        ? x.metrics.avg / 1000
        : field === 'elapsed'
          ? x.metrics.elapsed / 1000
          : x.metrics[field],
  );
  const max = Math.max(0.01, ...data.filter((n) => n != null));
  const format = (v) => (field === 'elapsed' ? clock(v * 1000) : fmt(v, field === 'avg' ? 2 : 0));
  const x = (i) => 24 + (i * (w - 48)) / Math.max(1, list.length - 1),
    y = (v) => h - 29 - ((h - 64) * v) / max;
  return (
    <div className="trend" ref={ref}>
      <svg viewBox={'0 0 ' + w + ' ' + h}>
        {[0, 0.5, 1].map((p) => (
          <line key={p} stroke="#e3e5e8" x1={5} x2={w - 5} y1={y(max * p)} y2={y(max * p)} />
        ))}
        <path
          d={data
            .map((v, i) =>
              v === null ? '' : (i === 0 || data[i - 1] == null ? 'M' : 'L') + x(i) + ' ' + y(v),
            )
            .join(' ')}
          stroke="#eb0c21"
          strokeWidth="2.4"
          fill="none"
        />
        {data.map((v, i) => (
          <g key={i}>
            {v != null && (
              <circle cx={x(i)} cy={y(v)} r="4" fill="#fff" stroke="#e7091c" strokeWidth="2" />
            )}
            {((w - 48) / data.length > 39 ||
              field !== 'elapsed' ||
              i % 2 === 0 ||
              i === data.length - 1) && (
              <text fill="#17171a" y={y(v || 0) - 11} x={x(i)} textAnchor="middle">
                {v == null ? '—' : format(v)}
              </text>
            )}
            <text x={x(i)} y={h - 6} textAnchor="middle">
              #{records.length - data.length + i + 1}
            </text>
          </g>
        ))}
      </svg>
      <p className="muted">
        {t('按训练顺序，最近', 'Chronological · last')} {data.length} {t('次', 'sessions')}
      </p>
    </div>
  );
}
