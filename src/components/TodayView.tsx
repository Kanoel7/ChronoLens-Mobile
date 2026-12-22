import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Database,
  Monitor,
  ShieldAlert,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  AnalyticsSource,
  DayTimelineData,
  DeviceFilter,
  UsagePermissionStatus,
} from '../types/chronolens';
import { formatDuration, formatPrettyDate } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface TodayViewProps {
  timeline: DayTimelineData;
  deviceFilter: DeviceFilter;
  hourlySource: AnalyticsSource;
  onChangeHourlySource: (s: AnalyticsSource) => void;
  permission: UsagePermissionStatus | null;
  onOpenUsageSettings: () => void;
  onLoadDemo: () => void;
  aiRunning: boolean;
  aiMessage: string | null;
  onRunAiAutoTag: () => void;
  onConfirmAllAi: () => void;
  onDiscardAllAi: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  timeline,
  deviceFilter,
  hourlySource,
  onChangeHourlySource,
  permission,
  onOpenUsageSettings,
  onLoadDemo,
  aiRunning,
  aiMessage,
  onRunAiAutoTag,
  onConfirmAllAi,
  onDiscardAllAi,
}) => {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const visibleHours = useMemo(() => {
    // Show active window (e.g. 08:00..23:00 or any hours with data)
    const active = timeline.hourlyBuckets.filter((b) => b.totalMinutes > 0);
    if (active.length === 0) return timeline.hourlyBuckets.slice(8, 22);
    const minH = Math.max(0, Math.min(8, active[0].hour));
    const maxH = Math.min(23, Math.max(21, active[active.length - 1].hour));
    return timeline.hourlyBuckets.slice(minH, maxH + 1);
  }, [timeline.hourlyBuckets]);

  const maxHourMin = useMemo(
    () => Math.max(15, ...visibleHours.map((b) => b.totalMinutes)),
    [visibleHours]
  );

  const activeBucket = useMemo(() => {
    if (selectedHour !== null) {
      return timeline.hourlyBuckets[selectedHour] || null;
    }
    const peak = [...visibleHours].sort((a, b) => b.totalMinutes - a.totalMinutes)[0];
    return peak && peak.totalMinutes > 0 ? peak : null;
  }, [selectedHour, timeline.hourlyBuckets, visibleHours]);

  // PC vs Android balance percentages
  const combinedSec = timeline.pcActiveSec + timeline.mobileActiveSec;
  const pcPct =
    deviceFilter === 'pc'
      ? 100
      : deviceFilter === 'android'
        ? 0
        : combinedSec > 0
          ? Math.round((timeline.pcActiveSec / combinedSec) * 100)
          : 0;
  const mobPct =
    deviceFilter === 'android'
      ? 100
      : deviceFilter === 'pc'
        ? 0
        : combinedSec > 0
          ? 100 - pcPct
          : 0;

  const hasUnreviewedAi = timeline.tags.some((t) => t.isAiUnreviewed);

  // Collect legend items across visible hours
  const legendItems = useMemo(() => {
    const map = new Map<string, { color: string; minutes: number }>();
    for (const h of visibleHours) {
      for (const s of h.segments) {
        const cur = map.get(s.name);
        if (cur) cur.minutes += s.minutes;
        else map.set(s.name, { color: s.color, minutes: s.minutes });
      }
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, color: v.color, minutes: v.minutes }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6);
  }, [visibleHours]);

  const topAppMax = timeline.topApps[0]?.durationSec || 1;

  return (
    <div className="flex flex-col gap-3.5 pb-28">
      {/* Android Usage Access Permission Banner */}
      {permission && !permission.granted && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-3.5 border-amber-400/30 bg-amber-500/10 flex flex-col gap-2.5"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-semibold text-amber-100">
                Разреши доступ к истории использования
              </div>
              <div className="text-[11px] text-amber-200/80 mt-0.5 leading-relaxed">
                Чтобы ChronoLens автоматически трекал твои Android-приложения (и сразу подтянул
                последние 7 дней), включи Usage Access для ChronoLens.
              </div>
              <div className="text-[10px] text-amber-200/65 mt-1 leading-relaxed">
                Если Android пишет «Доступ запрещён»: зажми иконку ChronoLens → О приложении → ⋮ (или внизу) → «Разрешить ограниченные настройки».
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                hapticTap('medium');
                onOpenUsageSettings();
              }}
              className="flex-1 py-2 rounded-xl bg-amber-400 text-[#09090d] text-xs font-semibold active:scale-[0.98] transition-transform"
            >
              Открыть настройки доступа
            </button>
            <button
              onClick={() => {
                hapticTap('light');
                onLoadDemo();
              }}
              className="px-3 py-2 rounded-xl bg-white/[0.08] text-zinc-200 text-xs font-medium active:scale-[0.98] transition-transform flex items-center gap-1"
            >
              <Database className="w-3.5 h-3.5" />
              Демо
            </button>
          </div>
        </motion.div>
      )}

      {/* Hero Focus Pulse Card */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="glass-card-accent rounded-2xl p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
              {formatPrettyDate(timeline.date)}
            </div>
            <div className="text-3xl font-bold tracking-tight text-white mt-0.5 tabular-nums">
              {formatDuration(timeline.totalActiveSec)}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">
              Размечено тегами: {formatDuration(timeline.totalTaggedSec)} · Переключений:{' '}
              {timeline.contextSwitches}
            </div>
          </div>

          <button
            disabled={aiRunning}
            onClick={() => {
              hapticTap('medium');
              onRunAiAutoTag();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/35 text-xs font-semibold text-indigo-100 active:scale-95 transition-all disabled:opacity-50"
          >
            <Sparkles className={`w-3.5 h-3.5 text-indigo-300 ${aiRunning ? 'animate-spin' : ''}`} />
            <span>{aiRunning ? 'AI...' : 'AI Теги'}</span>
          </button>
        </div>

        {/* PC vs Android balance bar */}
        <div className="mt-3.5">
          <div className="h-2.5 rounded-full bg-white/[0.07] overflow-hidden flex">
            {pcPct > 0 && (
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pcPct}%` }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="h-full bg-gradient-to-r from-indigo-500 to-sky-400"
              />
            )}
            {mobPct > 0 && (
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${mobPct}%` }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300"
              />
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-300 mt-1.5">
            <span className="flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-sky-300" />
              ПК · {pcPct}% ({formatDuration(timeline.pcActiveSec)})
            </span>
            <span className="flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-emerald-300" />
              Android · {mobPct}% ({formatDuration(timeline.mobileActiveSec)})
            </span>
          </div>
        </div>
      </motion.div>

      {/* AI feedback / confirm unreviewed blocks */}
      {(aiMessage || hasUnreviewedAi) && (
        <div className="glass-card rounded-2xl p-3 border-indigo-400/25 flex flex-col gap-2">
          {aiMessage && <div className="text-xs text-indigo-100 leading-relaxed">{aiMessage}</div>}
          {hasUnreviewedAi && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  hapticTap('medium');
                  onConfirmAllAi();
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-medium active:scale-95"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Подтвердить AI-теги
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDiscardAllAi();
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/25 text-rose-200 text-xs font-medium active:scale-95 flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5" /> Сбросить
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stacked Hourly Activity Bars (Dominant tag/app on TOP!) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
        className="glass-card rounded-2xl p-3.5"
      >
        <div className="flex items-center justify-between mb-2">
          <div>
            <div className="text-xs font-semibold text-zinc-100">Активность по часам</div>
            <div className="text-[10px] text-zinc-500">Сверху столбца — главный тег / приложение</div>
          </div>
          <div className="flex items-center p-0.5 rounded-lg bg-white/[0.05] border border-white/[0.07]">
            <button
              onClick={() => {
                hapticTap('light');
                onChangeHourlySource('tag');
              }}
              className={`px-2.5 py-1 rounded-md text-[10px] font-semibold transition-all ${
                hourlySource === 'tag'
                  ? 'bg-indigo-500/28 text-indigo-100'
                  : 'text-zinc-400'
              }`}
            >
              Tags
            </button>
            <button
              onClick={() => {
                hapticTap('light');
                onChangeHourlySource('app');
              }}
              className={`px-2.5 py-1 rounded-md text-[10px] font-semibold transition-all ${
                hourlySource === 'app'
                  ? 'bg-sky-500/25 text-sky-100'
                  : 'text-zinc-400'
              }`}
            >
              Apps
            </button>
          </div>
        </div>

        <div className="h-[110px] flex items-end gap-1 pt-3">
          {visibleHours.map((b) => {
            const isSel = activeBucket?.hour === b.hour;
            return (
              <button
                key={b.hour}
                onClick={() => {
                  hapticTap('light');
                  setSelectedHour(b.hour);
                }}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
              >
                <div
                  className={`w-full max-w-[18px] rounded-t-[5px] rounded-b-[2px] overflow-hidden flex flex-col gap-[1.5px] transition-transform ${
                    isSel ? 'scale-[1.06] ring-1 ring-white/50' : ''
                  }`}
                >
                  {b.segments.length === 0 ? (
                    <div className="h-[3px] w-full bg-white/[0.06] rounded-full" />
                  ) : (
                    b.segments.map((seg) => {
                      const px = Math.max(3, Math.round((seg.minutes / maxHourMin) * 82));
                      return (
                        <motion.div
                          key={seg.name}
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{ duration: 0.3 }}
                          style={{ height: `${px}px`, backgroundColor: seg.color }}
                          className="w-full origin-bottom"
                        />
                      );
                    })
                  )}
                </div>
                <span
                  className={`text-[9px] tabular-nums ${
                    isSel ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                  }`}
                >
                  {b.hour % 2 === 0 ? `${b.hour}` : ''}
                </span>
              </button>
            );
          })}
        </div>

        {activeBucket && activeBucket.totalMinutes > 0 && (
          <div className="mt-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-[11px]">
            <div className="flex items-center justify-between text-zinc-200 font-medium mb-1">
              <span>
                {String(activeBucket.hour).padStart(2, '0')}:00 –{' '}
                {String(activeBucket.hour).padStart(2, '0')}:59
              </span>
              <span className="text-indigo-300 tabular-nums">
                {Math.round(activeBucket.totalMinutes)} мин
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeBucket.segments.slice(0, 4).map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1 text-[10px] text-zinc-300">
                  <span
                    className="w-2 h-2 rounded-[2px]"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.name} {Math.round(s.minutes)}м
                </span>
              ))}
            </div>
          </div>
        )}

        {legendItems.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2.5">
            {legendItems.map((l) => (
              <span key={l.name} className="inline-flex items-center gap-1.5 text-[10px] text-zinc-400">
                <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: l.color }} />
                {l.name}
              </span>
            ))}
          </div>
        )}
      </motion.div>

      {/* Top Apps with Device Badges */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.1 }}
        className="glass-card rounded-2xl p-3.5"
      >
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-semibold text-zinc-100">Топ приложений сегодня</div>
          <span className="text-[10px] text-zinc-500">{timeline.topApps.length} прил.</span>
        </div>

        {timeline.topApps.length === 0 ? (
          <div className="py-5 text-center text-xs text-zinc-500">
            Пока нет данных за этот день.
            <button
              onClick={onLoadDemo}
              className="block mx-auto mt-2 px-3 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs"
            >
              Загрузить демо-историю (14 дней)
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {timeline.topApps.slice(0, 6).map((a) => {
              const pct = Math.max(4, Math.round((a.durationSec / topAppMax) * 100));
              const isPc = a.devicePlatform === 'windows';
              return (
                <div key={`${a.name}-${a.devicePlatform}`} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: a.color }}
                      />
                      <span className="truncate text-zinc-100 font-medium">{a.name}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${
                          isPc
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {isPc ? 'ПК' : 'Android'}
                      </span>
                    </div>
                    <span className="text-zinc-300 font-semibold tabular-nums shrink-0">
                      {formatDuration(a.durationSec)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.4 }}
                      style={{ backgroundColor: a.color }}
                      className="h-full rounded-full opacity-85"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.div>
    </div>
  );
};
