import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Clock, Flame, Shuffle, Sparkles } from 'lucide-react';
import {
  AnalyticsSource,
  InsightsData,
  PeriodRecapResult,
} from '../types/chronolens';
import { formatDuration } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface InsightsViewProps {
  rangeDays: number;
  onChangeRange: (days: number) => void;
  source: AnalyticsSource;
  onChangeSource: (src: AnalyticsSource) => void;
  data: InsightsData;
  recap: PeriodRecapResult | null;
  recapLoading: boolean;
  onGenerateRecap: () => void;
}

const RANGES = [
  { label: '7д', days: 7 },
  { label: '30д', days: 30 },
  { label: '90д', days: 90 },
  { label: 'Год', days: 365 },
  { label: 'Всё', days: 2000 },
];

const HOURLY_MAX_PX = 114;

export const InsightsView: React.FC<InsightsViewProps> = ({
  rangeDays,
  onChangeRange,
  source,
  onChangeSource,
  data,
  recap,
  recapLoading,
  onGenerateRecap,
}) => {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const visibleSlots = useMemo(() => {
    const active = data.hourlyProfile.filter((h) => h.avgActiveMinutes > 0.5);
    if (active.length === 0) return data.hourlyProfile.slice(7, 23);
    const minH = Math.max(0, Math.min(7, active[0].hour));
    const maxH = Math.min(23, Math.max(22, active[active.length - 1].hour));
    return data.hourlyProfile.slice(minH, maxH + 1);
  }, [data.hourlyProfile]);

  const maxActiveMin = useMemo(
    () => Math.max(10, ...visibleSlots.map((h) => h.avgActiveMinutes)),
    [visibleSlots]
  );

  const activeSlot = useMemo(() => {
    if (selectedHour !== null) return data.hourlyProfile[selectedHour] || null;
    if (data.peakFocusHour !== null) return data.hourlyProfile[data.peakFocusHour] || null;
    return visibleSlots[0] || null;
  }, [selectedHour, data.hourlyProfile, data.peakFocusHour, visibleSlots]);

  const totalDistSec =
    data.tagDistribution.reduce((a, t) => a + t.durationSec, 0) || 1;
  const labelStep = visibleSlots.length > 16 ? 3 : 2;

  return (
    <div className="flex flex-col gap-4 pb-28">
      {/* Period Selector & Tags/Apps Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.075]">
          {RANGES.map((r) => (
            <button
              key={r.days}
              onClick={() => {
                hapticTap('light');
                onChangeRange(r.days);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                rangeDays === r.days
                  ? 'bg-indigo-500/28 text-indigo-100 border border-indigo-400/30'
                  : 'text-zinc-400'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.075]">
          <button
            onClick={() => {
              hapticTap('light');
              onChangeSource('tag');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              source === 'tag' ? 'bg-indigo-500/28 text-indigo-100' : 'text-zinc-400'
            }`}
          >
            Tags
          </button>
          <button
            onClick={() => {
              hapticTap('light');
              onChangeSource('app');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              source === 'app' ? 'bg-sky-500/25 text-sky-100' : 'text-zinc-400'
            }`}
          >
            Apps
          </button>
        </div>
      </div>

      {/* 4 Desktop-Parity KPI Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Среднее / день</span>
            <Clock className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-3xl font-bold text-zinc-100 tabular-nums mt-0.5">
            {data.avgDailyActiveHours}ч
          </div>
          <div className="text-xs text-zinc-400">
            Всего {data.totalActiveHours}ч за период
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Deep Work / день</span>
            <Flame className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-3xl font-bold text-emerald-300 tabular-nums">
              {data.avgDeepWorkHours}ч
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-xs font-bold text-emerald-200 tabular-nums">
              {data.avgDeepWorkPct}%
            </span>
          </div>
          <div className="text-xs text-zinc-400">В среднем {data.avgDeepWorkPct}% дня в фокусе</div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Пиковый час</span>
            <Activity className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-3xl font-bold text-indigo-200 tabular-nums mt-0.5">
            {data.peakFocusHour !== null
              ? `${String(data.peakFocusHour).padStart(2, '0')}:00`
              : '—'}
          </div>
          <div className="text-xs text-zinc-400">Макс. средняя активность</div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Переключения</span>
            <Shuffle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-3xl font-bold text-zinc-100 tabular-nums mt-0.5">
            {data.avgSwitchesPerHour}
          </div>
          <div className="text-xs text-zinc-400">смен прил. / час</div>
        </div>
      </div>

      {/* Hourly Average Profile — FIXED BASELINE & PROPORTIONAL HEIGHTS */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl p-4"
      >
        <div className="mb-3">
          <div className="text-[15px] font-semibold text-zinc-100">
            Средний день по часам ({RANGES.find((r) => r.days === rangeDays)?.label})
          </div>
          <div className="text-xs text-zinc-400 mt-0.5">
            Нажми на час · сверху столбца — доминирующий {source === 'tag' ? 'тег' : 'app'}
          </div>
        </div>

        {/* Bars aligned strictly on one horizontal baseline */}
        <div className="h-[126px] flex items-end gap-[3px] pt-2 border-b border-white/[0.08]">
          {visibleSlots.map((slot) => {
            const isSel = activeSlot?.hour === slot.hour;
            const totalPx =
              slot.avgActiveMinutes > 0
                ? Math.max(5, Math.round((slot.avgActiveMinutes / maxActiveMin) * HOURLY_MAX_PX))
                : 0;
            const topSegs = slot.breakdown.slice(0, 5);
            return (
              <button
                key={slot.hour}
                onClick={() => {
                  hapticTap('light');
                  setSelectedHour(slot.hour);
                }}
                className="flex-1 h-full flex items-end justify-center pb-0.5"
              >
                {totalPx === 0 ? (
                  <div className="w-full h-[3px] rounded-full bg-white/[0.06]" />
                ) : (
                  <div
                    style={{ height: `${totalPx}px` }}
                    className={`w-full rounded-t-[4px] rounded-b-[1.5px] overflow-hidden flex flex-col gap-[1px] transition-all ${
                      isSel ? 'ring-1 ring-white/75 scale-[1.05]' : 'opacity-92'
                    }`}
                  >
                    {topSegs.map((seg) => (
                      <div
                        key={seg.tagName}
                        style={{
                          flexGrow: Math.max(0.15, seg.avgMinutes),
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

        {/* Fixed-height X-axis labels row */}
        <div className="flex items-center gap-[3px] h-5 mt-1">
          {visibleSlots.map((slot, idx) => {
            const isSel = activeSlot?.hour === slot.hour;
            const show = idx % labelStep === 0 || isSel;
            return (
              <div
                key={slot.hour}
                className={`flex-1 text-center text-[11px] leading-5 tabular-nums ${
                  isSel ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                }`}
              >
                {show ? slot.hour : '\u00A0'}
              </div>
            );
          })}
        </div>

        {activeSlot && (
          <div className="mt-3 p-3 rounded-xl bg-white/[0.045] border border-white/[0.07] text-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold text-zinc-100">
                {String(activeSlot.hour).padStart(2, '0')}:00 –{' '}
                {String(activeSlot.hour).padStart(2, '0')}:59
              </span>
              <span className="text-indigo-300 font-semibold tabular-nums">
                ~{activeSlot.avgActiveMinutes} мин / день
              </span>
            </div>
            {activeSlot.breakdown.length === 0 ? (
              <div className="text-xs text-zinc-400">Обычно нет активности в этот час</div>
            ) : (
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                {activeSlot.breakdown.slice(0, 4).map((b) => (
                  <span key={b.tagName} className="inline-flex items-center gap-1.5 text-xs text-zinc-200">
                    <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: b.color }} />
                    {b.tagName} {b.avgMinutes}м ({Math.round(b.share * 100)}%)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* AI Period Recap Card */}
      <div className="glass-card-accent rounded-2xl p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-300" />
            <span className="text-sm font-semibold text-indigo-100">AI Period Recap</span>
          </div>
          <button
            disabled={recapLoading}
            onClick={() => {
              hapticTap('medium');
              onGenerateRecap();
            }}
            className="px-3 py-1.5 rounded-xl bg-indigo-500/30 border border-indigo-400/35 text-xs font-semibold text-indigo-100 active:scale-95 disabled:opacity-50"
          >
            {recapLoading ? 'Генерация...' : recap?.ok ? 'Обновить' : 'Сгенерировать'}
          </button>
        </div>

        {recap?.ok ? (
          <div className="flex flex-col gap-2">
            {recap.headline && (
              <div className="text-sm font-bold text-white">{recap.headline}</div>
            )}
            {recap.overview && (
              <p className="text-xs text-zinc-200 leading-relaxed">{recap.overview}</p>
            )}
            {recap.highlights && recap.highlights.length > 0 && (
              <ul className="flex flex-col gap-1.5 mt-0.5">
                {recap.highlights.map((h, i) => (
                  <li key={i} className="text-xs text-indigo-100/90 flex gap-2">
                    <span className="text-indigo-300">•</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : recap?.error ? (
          <div className="text-xs text-rose-200">{recap.error}</div>
        ) : (
          <div className="text-xs text-zinc-300/90 leading-relaxed">
            Нажми «Сгенерировать», чтобы AI проанализировал твои привычки за период (
            {data.fromDate} — {data.toDate}).
          </div>
        )}
      </div>

      {/* Period Tag/App Distribution */}
      <div className="glass-card rounded-2xl p-4">
        <div className="text-[15px] font-semibold text-zinc-100 mb-3">
          Распределение за период ({source === 'tag' ? 'Теги' : 'Приложения'})
        </div>
        <div className="flex flex-col gap-3">
          {data.tagDistribution.slice(0, 8).map((item) => {
            const pct = Math.round((item.durationSec / totalDistSec) * 100);
            return (
              <div key={item.name} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-zinc-100 font-medium">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.name}
                  </span>
                  <span className="text-zinc-300 font-semibold tabular-nums">
                    {formatDuration(item.durationSec)} · {pct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    style={{ width: `${Math.max(2, pct)}%`, backgroundColor: item.color }}
                    className="h-full rounded-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
