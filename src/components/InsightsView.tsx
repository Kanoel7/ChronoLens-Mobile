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

  return (
    <div className="flex flex-col gap-3.5 pb-28">
      {/* Period Selector & Tags/Apps Toggle (exact Desktop Insights parity) */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.075]">
          {RANGES.map((r) => (
            <button
              key={r.days}
              onClick={() => {
                hapticTap('light');
                onChangeRange(r.days);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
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
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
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
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
              source === 'app' ? 'bg-sky-500/25 text-sky-100' : 'text-zinc-400'
            }`}
          >
            Apps
          </button>
        </div>
      </div>

      {/* 4 Desktop-Parity KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Среднее / день</span>
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-zinc-100 tabular-nums">
            {data.avgDailyActiveHours}ч
          </div>
          <div className="text-[10px] text-zinc-500">
            Всего {data.totalActiveHours}ч за период
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Deep Work / день</span>
            <Flame className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-300 tabular-nums">
            {data.avgDeepWorkHours}ч
          </div>
          <div className="text-[10px] text-zinc-500">Блоки фокуса ≥ 25 мин</div>
        </div>

        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Пиковый час</span>
            <Activity className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-indigo-200 tabular-nums">
            {data.peakFocusHour !== null
              ? `${String(data.peakFocusHour).padStart(2, '0')}:00`
              : '—'}
          </div>
          <div className="text-[10px] text-zinc-500">Макс. средняя активность</div>
        </div>

        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Переключения</span>
            <Shuffle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-zinc-100 tabular-nums">
            {data.avgSwitchesPerHour}
          </div>
          <div className="text-[10px] text-zinc-500">смен приложений / час</div>
        </div>
      </div>

      {/* Hourly Average Profile (24h stacked bars, DOMINANT ON TOP!) */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl p-3.5"
      >
        <div className="flex items-center justify-between mb-2">
          <div>
            <div className="text-xs font-semibold text-zinc-100">
              Средний день по часам ({RANGES.find((r) => r.days === rangeDays)?.label})
            </div>
            <div className="text-[10px] text-zinc-500">
              Нажми на час · сверху столбца — доминирующий {source === 'tag' ? 'тег' : 'app'}
            </div>
          </div>
        </div>

        <div className="h-[116px] flex items-end gap-[3px] pt-3">
          {visibleSlots.map((slot) => {
            const isSel = activeSlot?.hour === slot.hour;
            return (
              <button
                key={slot.hour}
                onClick={() => {
                  hapticTap('light');
                  setSelectedHour(slot.hour);
                }}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1"
              >
                <div
                  className={`w-full rounded-t-[4px] rounded-b-[1.5px] overflow-hidden flex flex-col gap-[1px] transition-all ${
                    isSel ? 'ring-1 ring-white/70 scale-[1.05]' : 'opacity-90'
                  }`}
                >
                  {slot.breakdown.length === 0 ? (
                    <div className="h-[3px] w-full bg-white/[0.06] rounded-full" />
                  ) : (
                    slot.breakdown.map((seg) => {
                      const px = Math.max(
                        2,
                        Math.round((seg.avgMinutes / maxActiveMin) * 86)
                      );
                      return (
                        <div
                          key={seg.tagName}
                          style={{ height: `${px}px`, backgroundColor: seg.color }}
                          className="w-full"
                        />
                      );
                    })
                  )}
                </div>
                <span
                  className={`text-[8.5px] tabular-nums ${
                    isSel ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                  }`}
                >
                  {slot.hour % 3 === 0 ? `${slot.hour}` : ''}
                </span>
              </button>
            );
          })}
        </div>

        {activeSlot && (
          <div className="mt-2.5 p-2.5 rounded-xl bg-white/[0.045] border border-white/[0.07] text-[11px]">
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-zinc-100">
                {String(activeSlot.hour).padStart(2, '0')}:00 –{' '}
                {String(activeSlot.hour).padStart(2, '0')}:59
              </span>
              <span className="text-indigo-300 font-semibold tabular-nums">
                ~{activeSlot.avgActiveMinutes} мин / день
              </span>
            </div>
            {activeSlot.breakdown.length === 0 ? (
              <div className="text-[10px] text-zinc-500">Обычно нет активности в этот час</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeSlot.breakdown.slice(0, 4).map((b) => (
                  <span key={b.tagName} className="inline-flex items-center gap-1 text-[10px] text-zinc-300">
                    <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: b.color }} />
                    {b.tagName} {b.avgMinutes}м ({Math.round(b.share * 100)}%)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* AI Period Recap Card */}
      <div className="glass-card-accent rounded-2xl p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-300" />
            <span className="text-xs font-semibold text-indigo-100">AI Period Recap</span>
          </div>
          <button
            disabled={recapLoading}
            onClick={() => {
              hapticTap('medium');
              onGenerateRecap();
            }}
            className="px-2.5 py-1 rounded-lg bg-indigo-500/30 border border-indigo-400/35 text-[10.5px] font-semibold text-indigo-100 active:scale-95 disabled:opacity-50"
          >
            {recapLoading ? 'Генерация...' : recap?.ok ? 'Обновить' : 'Сгенерировать'}
          </button>
        </div>

        {recap?.ok ? (
          <div className="flex flex-col gap-2">
            {recap.headline && (
              <div className="text-xs font-bold text-white">{recap.headline}</div>
            )}
            {recap.overview && (
              <p className="text-[11.5px] text-zinc-200 leading-relaxed">{recap.overview}</p>
            )}
            {recap.highlights && recap.highlights.length > 0 && (
              <ul className="flex flex-col gap-1 mt-0.5">
                {recap.highlights.map((h, i) => (
                  <li key={i} className="text-[11px] text-indigo-100/90 flex gap-1.5">
                    <span className="text-indigo-300">•</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : recap?.error ? (
          <div className="text-[11px] text-rose-200">{recap.error}</div>
        ) : (
          <div className="text-[11px] text-zinc-300/85 leading-relaxed">
            Нажми «Сгенерировать», чтобы AI проанализировал твои привычки за выбранный период (
            {data.fromDate} — {data.toDate}) по всем выбранным устройствам.
          </div>
        )}
      </div>

      {/* Period Tag/App Distribution */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="text-xs font-semibold text-zinc-100 mb-2.5">
          Распределение за период ({source === 'tag' ? 'Теги' : 'Приложения'})
        </div>
        <div className="flex flex-col gap-2">
          {data.tagDistribution.slice(0, 8).map((item) => {
            const pct = Math.round((item.durationSec / totalDistSec) * 100);
            return (
              <div key={item.name} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-zinc-200">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.name}
                  </span>
                  <span className="text-zinc-400 tabular-nums">
                    {formatDuration(item.durationSec)} · {pct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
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
