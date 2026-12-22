import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BarChart2, Check, TrendingUp } from 'lucide-react';
import {
  AnalyticsSource,
  StatsData,
  StatsGroupBy,
} from '../types/chronolens';
import { buildSmoothPath, formatDurationShort } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

export type StatsPresetId = '7d' | '30d' | '90d' | '1y' | 'all';

interface StatisticsViewProps {
  preset: StatsPresetId;
  onChangePreset: (p: StatsPresetId) => void;
  source: AnalyticsSource;
  onChangeSource: (s: AnalyticsSource) => void;
  data: StatsData;
}

const PRESETS: Array<{ id: StatsPresetId; label: string; groupBy: StatsGroupBy }> = [
  { id: '7d', label: '7д', groupBy: 'day' },
  { id: '30d', label: '30д', groupBy: 'day' },
  { id: '90d', label: '90д', groupBy: 'week' },
  { id: '1y', label: 'Год', groupBy: 'month' },
  { id: 'all', label: 'Всё', groupBy: 'month' },
];

const BAR_MAX_PX = 132;

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  preset,
  onChangePreset,
  source,
  onChangeSource,
  data,
}) => {
  const [chartMode, setChartMode] = useState<'bars' | 'line'>('bars');
  const [smooth, setSmooth] = useState(true);
  const [hiddenTags, setHiddenTags] = useState<Set<string>>(new Set());
  const [selectedBucket, setSelectedBucket] = useState<number | null>(null);

  const visibleSeries = useMemo(
    () => data.series.filter((s) => !hiddenTags.has(s.tagName)),
    [data.series, hiddenTags]
  );

  // Per bucket, compute stacked segments sorted DESCENDING so DOMINANT is ALWAYS ON TOP!
  const bucketStacks = useMemo(() => {
    return data.buckets.map((bucketKey, idx) => {
      const segs = visibleSeries
        .map((s) => ({
          name: s.tagName,
          color: s.color,
          hours: s.values[idx] || 0,
        }))
        .filter((x) => x.hours > 0)
        .sort((a, b) => b.hours - a.hours);
      const total = Math.round(segs.reduce((a, b) => a + b.hours, 0) * 100) / 100;
      return {
        key: bucketKey,
        label: data.bucketLabels[idx] || bucketKey,
        segments: segs,
        total,
      };
    });
  }, [data.buckets, data.bucketLabels, visibleSeries]);

  const maxBarHours = useMemo(
    () => Math.max(0.5, ...bucketStacks.map((b) => b.total)),
    [bucketStacks]
  );

  const maxLineHours = useMemo(() => {
    let m = 0.5;
    for (const s of visibleSeries.slice(0, 6)) {
      for (const v of s.values) if (v > m) m = v;
    }
    return m;
  }, [visibleSeries]);

  const activeIdx = useMemo(() => {
    if (selectedBucket !== null && selectedBucket < bucketStacks.length) {
      return selectedBucket;
    }
    for (let i = bucketStacks.length - 1; i >= 0; i--) {
      if (bucketStacks[i].total > 0) return i;
    }
    return Math.max(0, bucketStacks.length - 1);
  }, [selectedBucket, bucketStacks]);

  const activeBucket = bucketStacks[activeIdx] || null;

  const toggleTag = (name: string) => {
    setHiddenTags((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const totalVisibleHours = visibleSeries.reduce((a, s) => a + s.totalHours, 0);
  const effectiveSource = data.effectiveSource ?? source;
  const showingAppsFallback = source === 'tag' && effectiveSource === 'app';

  return (
    <div className="flex flex-col gap-4 pb-28">
      {/* Period & Source Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.075]">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                hapticTap('light');
                setSelectedBucket(null);
                onChangePreset(p.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                preset === p.id
                  ? 'bg-indigo-500/28 text-indigo-100 border border-indigo-400/30'
                  : 'text-zinc-400'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.075]">
          <button
            onClick={() => {
              hapticTap('light');
              setHiddenTags(new Set());
              onChangeSource('tag');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              source === 'tag'
                ? 'bg-indigo-500/28 text-indigo-100'
                : 'text-zinc-400'
            }`}
          >
            Tags
          </button>
          <button
            onClick={() => {
              hapticTap('light');
              setHiddenTags(new Set());
              onChangeSource('app');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              source === 'app'
                ? 'bg-sky-500/25 text-sky-100'
                : 'text-zinc-400'
            }`}
          >
            Apps
          </button>
        </div>
      </div>

      {/* Main Chart Card */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl p-4"
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <div className="text-[15px] font-semibold text-zinc-100">
              {effectiveSource === 'tag' ? 'Часы по тегам' : 'Часы по приложениям'}
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              {showingAppsFallback
                ? `Тегов пока нет — показаны приложения (${formatDurationShort(totalVisibleHours)})`
                : `Всего ${formatDurationShort(totalVisibleHours)} · ${chartMode === 'bars' ? 'сверху — лидер дня' : 'динамика'}`}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {chartMode === 'line' && (
              <button
                onClick={() => {
                  hapticTap('light');
                  setSmooth((s) => !s);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-xs font-medium text-zinc-200"
              >
                {smooth ? 'Smooth' : 'Linear'}
              </button>
            )}
            <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.08]">
              <button
                onClick={() => {
                  hapticTap('light');
                  setChartMode('bars');
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                  chartMode === 'bars' ? 'bg-indigo-500/30 text-indigo-100' : 'text-zinc-400'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" />
                Bars
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  setChartMode('line');
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                  chartMode === 'line' ? 'bg-indigo-500/30 text-indigo-100' : 'text-zinc-400'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Line
              </button>
            </div>
          </div>
        </div>

        {/* Chart Body */}
        {bucketStacks.length === 0 ? (
          <div className="h-40 flex items-center justify-center text-sm text-zinc-500">
            Нет данных за выбранный период
          </div>
        ) : chartMode === 'bars' ? (
          <div className="w-full">
            {/* Fixed-baseline bars row — ALL days (7d or 30d) fit 100% on screen with ZERO horizontal scrolling! */}
            <div
              className={`h-[144px] flex items-end pt-2 border-b border-white/[0.08] ${
                bucketStacks.length > 14 ? 'gap-[2px]' : 'gap-1.5'
              }`}
            >
              {bucketStacks.map((b, idx) => {
                const isSel = idx === activeIdx;
                const totalPx =
                  b.total > 0
                    ? Math.max(5, Math.round((b.total / maxBarHours) * BAR_MAX_PX))
                    : 0;
                const topSegs = b.segments.slice(0, 5);
                return (
                  <button
                    key={b.key}
                    onClick={() => setSelectedBucket(idx)}
                    className="flex-1 min-w-0 h-full flex items-end justify-center pb-0.5"
                  >
                    {totalPx === 0 ? (
                      <div className="w-full max-w-[26px] h-[3px] rounded-full bg-white/[0.06]" />
                    ) : (
                      <div
                        style={{ height: `${totalPx}px` }}
                        className={`w-full max-w-[28px] rounded-t-[4px] rounded-b-[1.5px] overflow-hidden flex flex-col gap-[1px] transition-all ${
                          isSel ? 'scale-[1.06] ring-1 ring-white/75' : 'opacity-92'
                        }`}
                      >
                        {topSegs.map((seg) => (
                          <div
                            key={seg.name}
                            style={{
                              flexGrow: Math.max(0.1, seg.hours),
                              flexBasis: 0,
                              minHeight: '2px',
                              backgroundColor: seg.color,
                            }}
                            className="w-full"
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Fixed-height evenly spaced labels row */}
            <div className="flex items-center justify-between h-5 mt-1.5 px-0.5">
              {bucketStacks.length <= 10
                ? bucketStacks.map((b, idx) => (
                    <div
                      key={b.key}
                      className={`flex-1 text-center text-[11px] leading-5 tabular-nums truncate ${
                        idx === activeIdx ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                      }`}
                    >
                      {b.label}
                    </div>
                  ))
                : [0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
                    const idx = Math.min(
                      bucketStacks.length - 1,
                      Math.round(frac * (bucketStacks.length - 1))
                    );
                    const b = bucketStacks[idx];
                    return (
                      <span
                        key={i}
                        className={`text-[11px] leading-5 tabular-nums ${
                          idx === activeIdx ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                        }`}
                      >
                        {b?.label || ''}
                      </span>
                    );
                  })}
            </div>
          </div>
        ) : (
          <div className="w-full h-[168px]">
            <svg viewBox="0 0 320 168" className="w-full h-full overflow-visible">
              {[0.25, 0.5, 0.75, 1].map((f) => {
                const y = 140 - f * 122;
                return (
                  <line
                    key={f}
                    x1="10"
                    x2="310"
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeDasharray="3 3"
                  />
                );
              })}
              {visibleSeries.slice(0, 6).map((s) => {
                const n = data.buckets.length;
                const step = n > 1 ? 296 / (n - 1) : 0;
                const pts = s.values.map((v, i) => ({
                  x: 12 + i * step,
                  y: 140 - (v / maxLineHours) * 122,
                }));
                const d = smooth
                  ? buildSmoothPath(pts)
                  : pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                return (
                  <g key={s.tagName}>
                    <path
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    {pts.length <= 14 &&
                      pts.map((p, i) => (
                        <circle
                          key={i}
                          cx={p.x}
                          cy={p.y}
                          r={i === activeIdx ? 4.2 : 2.6}
                          fill={s.color}
                          onClick={() => setSelectedBucket(i)}
                        />
                      ))}
                  </g>
                );
              })}
              {data.bucketLabels.map((lbl, i) => {
                const n = data.bucketLabels.length;
                if (n > 9 && i % Math.ceil(n / 7) !== 0 && i !== n - 1) return null;
                const step = n > 1 ? 296 / (n - 1) : 0;
                const x = 12 + i * step;
                return (
                  <text
                    key={i}
                    x={x}
                    y="160"
                    textAnchor="middle"
                    fill={i === activeIdx ? '#c7d2fe' : '#71717a'}
                    fontSize="10.5"
                  >
                    {lbl}
                  </text>
                );
              })}
            </svg>
          </div>
        )}

        {/* Selected Bucket Detail Strip */}
        {activeBucket && (
          <div className="mt-3 p-3 rounded-xl bg-white/[0.045] border border-white/[0.07] text-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold text-zinc-100">
                {activeBucket.label} · {formatDurationShort(activeBucket.total)}
              </span>
              {activeBucket.segments[0] && (
                <span className="text-xs text-indigo-300 font-semibold">
                  Лидер: {activeBucket.segments[0].name}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              {activeBucket.segments.slice(0, 5).map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1.5 text-xs text-zinc-200">
                  <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: s.color }} />
                  {s.name} {formatDurationShort(s.hours)}
                </span>
              ))}
            </div>
          </div>
        )}
      </motion.div>

      {/* Filterable Breakdown List */}
      <div className="glass-card rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-[15px] font-semibold text-zinc-100">
            Разбивка ({effectiveSource === 'tag' ? 'Теги' : 'Приложения'})
          </div>
          <span className="text-xs text-zinc-400">Тап — скрыть</span>
        </div>

        <div className="flex flex-col gap-3">
          {data.series.slice(0, 12).map((s) => {
            const hidden = hiddenTags.has(s.tagName);
            const pct =
              data.totalTaggedHours > 0
                ? Math.round((s.totalHours / data.totalTaggedHours) * 100)
                : 0;
            return (
              <button
                key={s.tagName}
                onClick={() => toggleTag(s.tagName)}
                className={`w-full text-left flex flex-col gap-1.5 transition-opacity ${
                  hidden ? 'opacity-35' : 'opacity-100'
                }`}
              >
                <div className="w-full flex items-center justify-between text-sm gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-md flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: hidden ? 'transparent' : `${s.color}33`,
                        borderColor: s.color,
                      }}
                    >
                      {!hidden && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="truncate text-zinc-100 font-medium">{s.tagName}</span>
                  </div>
                  <span className="text-zinc-200 font-semibold tabular-nums shrink-0">
                    {formatDurationShort(s.totalHours)} · {pct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    style={{ width: `${Math.max(2, pct)}%`, backgroundColor: s.color }}
                    className="h-full rounded-full"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
