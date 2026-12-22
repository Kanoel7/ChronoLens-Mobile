import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpCircle,
  CheckCircle2,
  Database,
  Flame,
  HelpCircle,
  Monitor,
  ShieldAlert,
  Smartphone,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  AnalyticsSource,
  DayTimelineData,
  DeviceFilter,
  UsagePermissionStatus,
} from '../types/chronolens';
import { MobileUpdateInfo } from '../services/updateService';
import { formatDuration, formatPrettyDate } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface TodayViewProps {
  timeline: DayTimelineData;
  deviceFilter: DeviceFilter;
  hourlySource: AnalyticsSource;
  onChangeHourlySource: (s: AnalyticsSource) => void;
  permission: UsagePermissionStatus | null;
  updateInfo: MobileUpdateInfo | null;
  onOpenUpdateSheet: () => void;
  onOpenUsageSettings: () => void;
  onLoadDemo: () => void;
  aiRunning: boolean;
  aiMessage: string | null;
  onRunAiAutoTag: () => void;
  onConfirmAllAi: () => void;
  onDiscardAllAi: () => void;
}

const CHART_MAX_PX = 114;

export const TodayView: React.FC<TodayViewProps> = ({
  timeline,
  deviceFilter,
  hourlySource,
  onChangeHourlySource,
  permission,
  updateInfo,
  onOpenUpdateSheet,
  onOpenUsageSettings,
  onLoadDemo,
  aiRunning,
  aiMessage,
  onRunAiAutoTag,
  onConfirmAllAi,
  onDiscardAllAi,
}) => {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);
  const [showDeepHelp, setShowDeepHelp] = useState(false);

  const visibleHours = useMemo(() => {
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
  const showingAppsFallback = hourlySource === 'tag' && timeline.tags.length === 0;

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
  const labelStep = visibleHours.length > 16 ? 3 : 2;

  return (
    <div className="flex flex-col gap-4 pb-28">
      {/* Prominent 1-tap Update Banner right on the Home Page! */}
      {updateInfo?.updateAvailable && !dismissedUpdate && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card-accent rounded-2xl p-3.5 border-indigo-400/45 flex items-center justify-between gap-2.5"
        >
          <button
            onClick={() => {
              hapticTap('medium');
              onOpenUpdateSheet();
            }}
            className="flex-1 flex items-center gap-3 text-left min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-500/30 border border-indigo-300/40 flex items-center justify-center shrink-0">
              <ArrowUpCircle className="w-5 h-5 text-indigo-200" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                Обновление v{updateInfo.latestVersion}
              </div>
              <div className="text-xs text-indigo-200/85 truncate">
                Нажми, чтобы обновиться в 1 клик
              </div>
            </div>
          </button>
          <button
            onClick={() => {
              hapticTap('medium');
              onOpenUpdateSheet();
            }}
            className="px-3 py-2 rounded-xl bg-indigo-500 text-white text-xs font-bold shrink-0 active:scale-95"
          >
            Обновить
          </button>
          <button
            onClick={() => setDismissedUpdate(true)}
            className="p-1.5 text-zinc-400 hover:text-zinc-200 shrink-0"
            aria-label="Скрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* Android Usage Access Permission Banner */}
      {permission && !permission.granted && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-4 border-amber-400/30 bg-amber-500/10 flex flex-col gap-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-amber-100">
                Разреши доступ к истории использования
              </div>
              <div className="text-xs text-amber-200/85 mt-1 leading-relaxed">
                Чтобы ChronoLens автоматически трекал твои Android-приложения (и сразу подтянул
                последние 7 дней), включи Usage Access для ChronoLens.
              </div>
              <div className="text-[11px] text-amber-200/70 mt-1.5 leading-relaxed">
                Если Android пишет «Доступ запрещён»: зажми иконку ChronoLens → О приложении → ⋮
                (или внизу) → «Разрешить ограниченные настройки».
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                hapticTap('medium');
                onOpenUsageSettings();
              }}
              className="flex-1 py-2.5 rounded-xl bg-amber-400 text-[#09090d] text-sm font-bold active:scale-[0.98] transition-transform"
            >
              Открыть настройки доступа
            </button>
            <button
              onClick={() => {
                hapticTap('light');
                onLoadDemo();
              }}
              className="px-3.5 py-2.5 rounded-xl bg-white/[0.08] text-zinc-200 text-xs font-semibold active:scale-[0.98] transition-transform flex items-center gap-1.5"
            >
              <Database className="w-4 h-4" />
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
            <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {formatPrettyDate(timeline.date)}
            </div>
            <div className="text-4xl font-bold tracking-tight text-white mt-1 tabular-nums">
              {formatDuration(timeline.totalActiveSec)}
            </div>
            <div className="text-xs text-zinc-300/80 mt-1">
              Теги: {formatDuration(timeline.totalTaggedSec)} · Переключений:{' '}
              {timeline.contextSwitches}
            </div>
          </div>

          <button
            disabled={aiRunning}
            onClick={() => {
              hapticTap('medium');
              onRunAiAutoTag();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/35 text-xs font-semibold text-indigo-100 active:scale-95 transition-all disabled:opacity-50"
          >
            <Sparkles className={`w-4 h-4 text-indigo-300 ${aiRunning ? 'animate-spin' : ''}`} />
            <span>{aiRunning ? 'AI...' : 'AI Теги'}</span>
          </button>
        </div>

        {/* PC vs Android balance bar */}
        <div className="mt-4">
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
          <div className="flex items-center justify-between text-xs text-zinc-200 mt-2">
            <span className="flex items-center gap-1.5">
              <Monitor className="w-4 h-4 text-sky-300" />
              ПК · {pcPct}% ({formatDuration(timeline.pcActiveSec)})
            </span>
            <span className="flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-emerald-300" />
              Android · {mobPct}% ({formatDuration(timeline.mobileActiveSec)})
            </span>
          </div>
        </div>
      </motion.div>

      {/* Today Deep Work vs Distractions (%) Gauge */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.03 }}
        className="glass-card rounded-2xl p-4 flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-emerald-400" />
            <span className="text-[15px] font-semibold text-zinc-100">Фокус vs Отвлечения</span>
          </div>
          <button
            onClick={() => {
              hapticTap('light');
              setShowDeepHelp((v) => !v);
            }}
            className="text-zinc-400 hover:text-zinc-200 p-1"
            title="Как считается Deep Work?"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/25 px-3 py-2.5">
            <div className="text-xs text-emerald-200/80">Deep Work</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold text-emerald-300 tabular-nums">
                {timeline.deepWorkPct}%
              </span>
              <span className="text-xs text-emerald-200/80 tabular-nums">
                {formatDuration(timeline.deepWorkSec)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-rose-500/12 border border-rose-400/25 px-3 py-2.5">
            <div className="text-xs text-rose-200/80">Соцсети / Отдых</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold text-rose-300 tabular-nums">
                {timeline.leisurePct}%
              </span>
              <span className="text-xs text-rose-200/80 tabular-nums">
                {formatDuration(timeline.leisureSec)}
              </span>
            </div>
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex">
          {timeline.deepWorkPct > 0 && (
            <div
              style={{ width: `${timeline.deepWorkPct}%` }}
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-300"
            />
          )}
          {timeline.leisurePct > 0 && (
            <div
              style={{ width: `${timeline.leisurePct}%` }}
              className="h-full bg-gradient-to-r from-rose-500 to-amber-400"
            />
          )}
        </div>

        {showDeepHelp && (
          <div className="text-xs text-zinc-400 bg-white/[0.04] rounded-xl p-2.5 border border-white/[0.06] leading-relaxed">
            <strong>Deep Work</strong> — непрерывные сессии фокуса (≥ 15м в рабочих/учебных тегах или рабочих приложениях).
            <strong> Соцсети / Отдых</strong> — YouTube, TikTok, Instagram, Telegram, игры и теги отдыха. Остальное время — нейтральное (настройки, звонки, мелкие утилиты).
          </div>
        )}
      </motion.div>

      {/* AI feedback / confirm unreviewed blocks */}
      {(aiMessage || hasUnreviewedAi) && (
        <div className="glass-card rounded-2xl p-3.5 border-indigo-400/25 flex flex-col gap-2.5">
          {aiMessage && <div className="text-xs text-indigo-100 leading-relaxed">{aiMessage}</div>}
          {hasUnreviewedAi && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  hapticTap('medium');
                  onConfirmAllAi();
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" /> Подтвердить AI-теги
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDiscardAllAi();
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/25 text-rose-200 text-xs font-semibold active:scale-95 flex items-center gap-1"
              >
                <XCircle className="w-4 h-4" /> Сбросить
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stacked Hourly Activity Bars — FIXED BASELINE & PROPORTIONAL HEIGHTS */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
        className="glass-card rounded-2xl p-4"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <div className="text-[15px] font-semibold text-zinc-100">Активность по часам</div>
            <div className="text-xs text-zinc-400 mt-0.5">
              {showingAppsFallback
                ? 'Тегов пока нет — показаны приложения'
                : 'Сверху столбца — лидер часа'}
            </div>
          </div>
          <div className="flex items-center p-0.5 rounded-xl bg-white/[0.05] border border-white/[0.07] shrink-0">
            <button
              onClick={() => {
                hapticTap('light');
                onChangeHourlySource('tag');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                hourlySource === 'app'
                  ? 'bg-sky-500/25 text-sky-100'
                  : 'text-zinc-400'
              }`}
            >
              Apps
            </button>
          </div>
        </div>

        {/* Bars aligned to a single crisp baseline */}
        <div className="flex items-end gap-1 h-[126px] pt-2 border-b border-white/[0.08]">
          {visibleHours.map((b) => {
            const isSel = activeBucket?.hour === b.hour;
            const totalPx =
              b.totalMinutes > 0
                ? Math.max(5, Math.round((b.totalMinutes / maxHourMin) * CHART_MAX_PX))
                : 0;
            const topSegs = b.segments.slice(0, 5);
            return (
              <button
                key={b.hour}
                onClick={() => {
                  hapticTap('light');
                  setSelectedHour(b.hour);
                }}
                className="flex-1 h-full flex items-end justify-center pb-0.5"
              >
                {totalPx === 0 ? (
                  <div className="w-full max-w-[16px] h-[3px] rounded-full bg-white/[0.06]" />
                ) : (
                  <div
                    style={{ height: `${totalPx}px` }}
                    className={`w-full max-w-[18px] rounded-t-[5px] rounded-b-[2px] overflow-hidden flex flex-col gap-[1px] transition-transform ${
                      isSel ? 'scale-[1.06] ring-1 ring-white/70' : ''
                    }`}
                  >
                    {topSegs.map((seg) => (
                      <div
                        key={seg.name}
                        style={{
                          flexGrow: Math.max(0.2, seg.minutes),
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

        {/* Fixed-height X-axis labels row (never shifts bars!) */}
        <div className="flex items-center gap-1 h-5 mt-1">
          {visibleHours.map((b, idx) => {
            const isSel = activeBucket?.hour === b.hour;
            const show = idx % labelStep === 0 || isSel;
            return (
              <div
                key={b.hour}
                className={`flex-1 text-center text-[11px] leading-5 tabular-nums ${
                  isSel ? 'text-indigo-200 font-bold' : 'text-zinc-500'
                }`}
              >
                {show ? b.hour : '\u00A0'}
              </div>
            );
          })}
        </div>

        {activeBucket && activeBucket.totalMinutes > 0 && (
          <div className="mt-2.5 p-3 rounded-xl bg-white/[0.045] border border-white/[0.07] text-xs">
            <div className="flex items-center justify-between text-zinc-100 font-semibold mb-1.5">
              <span>
                {String(activeBucket.hour).padStart(2, '0')}:00 –{' '}
                {String(activeBucket.hour).padStart(2, '0')}:59
              </span>
              <span className="text-indigo-300 tabular-nums">
                {Math.round(activeBucket.totalMinutes)} мин
              </span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              {activeBucket.segments.slice(0, 4).map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1.5 text-xs text-zinc-200">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.name} {s.minutes >= 1 ? `${Math.round(s.minutes)}м` : `${Math.round(s.minutes * 60)}с`}
                </span>
              ))}
            </div>
          </div>
        )}

        {legendItems.length > 0 && (
          <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 mt-3">
            {legendItems.map((l) => (
              <span key={l.name} className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: l.color }} />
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
        className="glass-card rounded-2xl p-4"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="text-[15px] font-semibold text-zinc-100">Топ приложений сегодня</div>
          <span className="text-xs text-zinc-400">{timeline.topApps.length} прил.</span>
        </div>

        {timeline.topApps.length === 0 ? (
          <div className="py-5 text-center text-sm text-zinc-400">
            Пока нет данных за этот день.
            <button
              onClick={onLoadDemo}
              className="block mx-auto mt-3 px-4 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-semibold"
            >
              Загрузить демо-историю (14 дней)
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {timeline.topApps.slice(0, 7).map((a) => {
              const pct = Math.max(4, Math.round((a.durationSec / topAppMax) * 100));
              const isPc = a.devicePlatform === 'windows';
              return (
                <div key={`${a.name}-${a.devicePlatform}`} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: a.color }}
                      />
                      <span className="truncate text-zinc-100 font-medium">{a.name}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-md font-medium shrink-0 ${
                          isPc
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {isPc ? 'ПК' : 'Android'}
                      </span>
                    </div>
                    <span className="text-zinc-200 font-semibold tabular-nums shrink-0">
                      {formatDuration(a.durationSec)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.4 }}
                      style={{ backgroundColor: a.color }}
                      className="h-full rounded-full opacity-90"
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
