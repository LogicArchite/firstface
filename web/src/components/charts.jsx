import React from 'react';
import { cn } from './ui.jsx';

/** 单色柱状图：适合"按天提交量"这类数据 */
export function BarChart({ data = [], height = 160, className, valueLabel = '' }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className={cn('w-full', className)}>
      <div className="relative flex items-end gap-[3px]" style={{ height }}>
        {[0.25, 0.5, 0.75].map((p) => (
          <div key={p} className="absolute inset-x-0 border-t border-dashed border-ink-100" style={{ bottom: `${p * 100}%` }} />
        ))}
        {data.map((d, i) => {
          const h = (d.value / max) * 100;
          return (
            <div key={`${d.label}-${i}`} className="group relative flex flex-1 flex-col items-center justify-end" style={{ height: '100%' }}>
              <div
                className={cn(
                  'w-full rounded-t-[3px] transition-colors',
                  d.value ? 'bg-ink-800 group-hover:bg-ink-900' : 'bg-ink-100',
                )}
                style={{ height: `${Math.max(d.value ? 3 : 1, h)}%` }}
              />
              <div className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded-md bg-ink-900 px-2 py-1 text-[11px] text-white group-hover:block">
                {d.label}：{d.value}
                {valueLabel}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-ink-400">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

/** 环形图（单色深浅） */
export function Donut({ segments = [], size = 132, thickness = 14, centerLabel, centerValue }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const palette = ['#18181b', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8'];
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f4f4f5" strokeWidth={thickness} />
          {total > 0 &&
            segments.map((seg, i) => {
              const len = (seg.value / total) * c;
              const el = (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={palette[i % palette.length]}
                  strokeWidth={thickness}
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-lg font-semibold text-ink-900">{centerValue ?? total}</span>
          {centerLabel ? <span className="text-[11px] text-ink-400">{centerLabel}</span> : null}
        </div>
      </div>
      <div className="space-y-1.5">
        {segments.map((seg, i) => (
          <div key={seg.label} className="flex items-center gap-2 text-[12px] text-ink-600">
            <span className="h-2 w-2 rounded-sm" style={{ background: palette[i % palette.length] }} />
            <span className="min-w-[52px]">{seg.label}</span>
            <span className="tabular font-medium text-ink-900">{seg.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 横向占比条 */
export function HBar({ label, value, total, suffix = '' }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[12px]">
        <span className="text-ink-600">{label}</span>
        <span className="tabular text-ink-900">
          {value}
          {suffix} <span className="text-ink-400">({pct}%)</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
        <div className="h-full rounded-full bg-ink-800" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** 迷你趋势线 */
export function Sparkline({ data = [], width = 120, height = 32, className }) {
  const values = data.map((d) => (typeof d === 'number' ? d : d.value));
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values
    .map((v, i) => `${i * step},${height - ((v - min) / (max - min || 1)) * (height - 4) - 2}`)
    .join(' ');
  return (
    <svg width={width} height={height} className={className} preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="#18181b" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
