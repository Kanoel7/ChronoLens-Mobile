import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Monitor,
  Plus,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  ActivityInterval,
  DayTimelineData,
  DeviceFilter,
} from '../types/chronolens';
import {
  formatDuration,
  formatPrettyDate,
  formatTime,
  hexToRgba,
  shiftDateStr,
} from '../lib/format';
import { mergeNearbyIntervals } from '../services/analyticsEngine';
import { hapticTap } from '../services/nativeBridge';

interface TimelineViewProps {
  date: string;
  onChangeDate: (next: string) => void;
  timeline: DayTimelineData;
  deviceFilter: DeviceFilter;
  aiRunning: boolean;
  onRunAiAutoTag: () => void;
  onCreateBlock: (startTs: number, endTs: number) => void;
  onEditBlock: (block: ActivityInterval) => void;
}

interface QuickCluster {
  kind: 'cluster';
  id: string;
  startTs: number;
  endTs: number;
  totalSec: number;
  isPc: boolean;
  items: ActivityInterval[];
  summaryApps: Array<{ name: string; color: string; sec: number }>;
}

interface SingleEntry {
  kind: 'single';
  item: ActivityInterval;
  isPc: boolean;
}

type LaneEntry = SingleEntry | QuickCluster;

interface TimelineRow {
  hour: number;
  label: string;
  pcEntries: LaneEntry[];
  mobEntries: LaneEntry[];
}

const SIGNIFICANT_APP_SEC = 180; // >= 3 minutes gets its own card; shorter checks group cleanly!

function buildCompactLaneEntries(items: ActivityInterval[], isPc: boolean, hour: number): LaneEntry[] {
  if (items.length === 0) return [];
  // First merge consecutive same-app / same-tag intervals separated by <= 2 minutes
  const merged = mergeNearbyIntervals(items, 120_000);

  const entries: LaneEntry[] = [];
  let quickBuf: ActivityInterval[] = [];

  const flushQuick = () => {
    if (quickBuf.length === 0) return;
    if (quickBuf.length === 1) {
      entries.push({ kind: 'single', item: quickBuf[0], isPc });
      quickBuf = [];
      return;
    }
    const startTs = quickBuf[0].startTs;
    const endTs = quickBuf[quickBuf.length - 1].endTs;
    const appTotals = new Map<string, { color: string; sec: number }>();
    let totalSec = 0;
    for (const q of quickBuf) {
      const s = Math.max(1, (q.endTs - q.startTs) / 1000);
      totalSec += s;
      const cur = appTotals.get(q.name);
      if (cur) cur.sec += s;
      else appTotals.set(q.name, { color: q.color || '#818cf8', sec: s });
    }
    const summaryApps = Array.from(appTotals.entries())
      .map(([name, v]) => ({ name, color: v.color, sec: v.sec }))
      .sort((a, b) => b.sec - a.sec);

    entries.push({
      kind: 'cluster',
      id: `cluster-${isPc ? 'pc' : 'mob'}-${hour}-${startTs}`,
      startTs,
      endTs,
      totalSec,
      isPc,
      items: quickBuf,
      summaryApps,
    });
    quickBuf = [];
  };

  for (const item of merged) {
    const durSec = Math.max(0, (item.endTs - item.startTs) / 1000);
    // Tag blocks or significant (>=3m) app sessions always stand out as clean primary cards
    if (item.track === 'tag' || durSec >= SIGNIFICANT_APP_SEC) {
      flushQuick();
      entries.push({ kind: 'single', item, isPc });
    } else {
      quickBuf.push(item);
    }
  }
  flushQuick();
  return entries;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  date,
  onChangeDate,
  timeline,
  deviceFilter,
  aiRunning,
  onRunAiAutoTag,
  onCreateBlock,
  onEditBlock,
}) => {
  const [expandedClusters, setExpandedClusters] = useState<Set<string>>(new Set());

  const toggleCluster = (id: string) => {
    hapticTap('light');
    setExpandedClusters((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const rows = useMemo<TimelineRow[]>(() => {
    const rawItems: ActivityInterval[] =
      timeline.tags.length > 0 ? [...timeline.tags] : [...timeline.apps];

    // If day has tags, also include significant untagged apps (>=3m) not covered by any tag
    if (timeline.tags.length > 0) {
      for (const app of mergeNearbyIntervals(timeline.apps, 120_000)) {
        if (app.endTs - app.startTs < SIGNIFICANT_APP_SEC * 1000) continue;
        const covered = timeline.tags.some(
          (t) =>
            t.devicePlatform === app.devicePlatform &&
            t.startTs <= app.startTs + 60_000 &&
            t.endTs >= app.endTs - 60_000
        );
        if (!covered) rawItems.push(app);
      }
    }

    const byHour = new Map<number, { pc: ActivityInterval[]; mob: ActivityInterval[] }>();
    for (const item of rawItems) {
      const h = new Date(item.startTs).getHours();
      if (!byHour.has(h)) byHour.set(h, { pc: [], mob: [] });
      const bucket = byHour.get(h)!;
      if (item.devicePlatform === 'windows') bucket.pc.push(item);
      else bucket.mob.push(item);
    }

    return Array.from(byHour.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([hour, v]) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        pcEntries: buildCompactLaneEntries(v.pc, true, hour),
        mobEntries: buildCompactLaneEntries(v.mob, false, hour),
      }));
  }, [timeline]);

  const handleQuickAdd = () => {
    hapticTap('medium');
    const now = Date.now();
    onCreateBlock(now - 30 * 60_000, now);
  };

  return (
    <div className="flex flex-col gap-3.5 pb-28">
      {/* Date Navigation & AI Trigger */}
      <div className="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              hapticTap('light');
              onChangeDate(shiftDateStr(date, -1));
            }}
            className="w-9 h-9 rounded-xl bg-white/[0.06] active:scale-90 flex items-center justify-center text-zinc-200 transition-transform"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="px-2 text-sm font-semibold text-zinc-100 min-w-[126px] text-center">
            {formatPrettyDate(date)}
          </span>
          <button
            onClick={() => {
              hapticTap('light');
              onChangeDate(shiftDateStr(date, 1));
            }}
            className="w-9 h-9 rounded-xl bg-white/[0.06] active:scale-90 flex items-center justify-center text-zinc-200 transition-transform"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <button
          disabled={aiRunning}
          onClick={() => {
            hapticTap('medium');
            onRunAiAutoTag();
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/22 border border-indigo-400/30 text-xs font-semibold text-indigo-100 active:scale-95 disabled:opacity-50"
        >
          <Sparkles className={`w-4 h-4 text-indigo-300 ${aiRunning ? 'animate-spin' : ''}`} />
          <span>{aiRunning ? '...' : 'AI Теги'}</span>
        </button>
      </div>

      {/* Compact Day Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="glass-card rounded-xl px-3.5 py-2.5">
          <div className="text-xs text-zinc-400">Активность</div>
          <div className="text-base font-bold text-zinc-100 tabular-nums mt-0.5">
            {formatDuration(timeline.totalActiveSec)}
          </div>
        </div>
        <div className="glass-card rounded-xl px-3.5 py-2.5">
          <div className="text-xs text-zinc-400">Размечено</div>
          <div className="text-base font-bold text-indigo-300 tabular-nums mt-0.5">
            {formatDuration(timeline.totalTaggedSec)}
          </div>
        </div>
        <div className="glass-card rounded-xl px-3.5 py-2.5">
          <div className="text-xs text-zinc-400">Тегов</div>
          <div className="text-base font-bold text-emerald-300 tabular-nums mt-0.5">
            {timeline.tags.length}
          </div>
        </div>
      </div>

      {/* Compact Vertical Flow Timeline */}
      {rows.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center flex flex-col items-center gap-2">
          <div className="text-base font-semibold text-zinc-200">Пустой день</div>
          <div className="text-xs text-zinc-400 max-w-[260px] leading-relaxed">
            За эту дату нет записей. Нажми «+», чтобы добавить блок тега вручную, или синхронизируй
            устройства.
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((row, rIdx) => {
            const showPc = deviceFilter !== 'android' && row.pcEntries.length > 0;
            const showMob = deviceFilter !== 'pc' && row.mobEntries.length > 0;
            if (!showPc && !showMob) return null;
            const dual = showPc && showMob;

            const renderEntries = (entries: LaneEntry[]) =>
              entries.map((entry) => {
                if (entry.kind === 'single') {
                  return (
                    <TimelineBlockCard
                      key={entry.item.id}
                      item={entry.item}
                      isPc={entry.isPc}
                      onTap={() => {
                        hapticTap('light');
                        if (entry.item.track === 'tag') onEditBlock(entry.item);
                        else onCreateBlock(entry.item.startTs, entry.item.endTs);
                      }}
                    />
                  );
                }

                const expanded = expandedClusters.has(entry.id);
                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl bg-white/[0.04] border border-white/[0.08] overflow-hidden"
                  >
                    <button
                      onClick={() => toggleCluster(entry.id)}
                      className="w-full text-left px-3.5 py-2.5 active:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-zinc-200">
                          {formatTime(entry.startTs)}–{formatTime(entry.endTs)} ·{' '}
                          <span className="text-indigo-300">{formatDuration(entry.totalSec)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                          <span>{entry.summaryApps.length} прил.</span>
                          {expanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {entry.summaryApps.slice(0, 5).map((a) => (
                          <span
                            key={a.name}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/[0.05] text-xs text-zinc-200"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: a.color }}
                            />
                            <span className="truncate max-w-[110px]">{a.name}</span>
                            <span className="text-zinc-400 tabular-nums">
                              {formatDuration(a.sec)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </button>

                    {expanded && (
                      <div className="px-3 pb-2.5 pt-1 border-t border-white/[0.06] flex flex-col gap-1.5">
                        {entry.items.map((sub) => (
                          <button
                            key={sub.id}
                            onClick={() => {
                              hapticTap('light');
                              onCreateBlock(sub.startTs, sub.endTs);
                            }}
                            className="w-full flex items-center justify-between text-xs py-1 px-2 rounded-lg active:bg-white/[0.06]"
                          >
                            <span className="flex items-center gap-2 min-w-0 text-zinc-200">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: sub.color || '#818cf8' }}
                              />
                              <span className="truncate">{sub.name}</span>
                            </span>
                            <span className="text-zinc-400 tabular-nums shrink-0 ml-2">
                              {formatTime(sub.startTs)} · {formatDuration((sub.endTs - sub.startTs) / 1000)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              });

            return (
              <motion.div
                key={row.hour}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(rIdx * 0.025, 0.2) }}
                className="grid grid-cols-[48px_1fr] gap-2 items-start"
              >
                <div className="text-xs font-semibold text-zinc-500 pt-2.5 tabular-nums">
                  {row.label}
                </div>

                <div
                  className={`grid gap-2 ${
                    dual ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {showPc && <div className="flex flex-col gap-2">{renderEntries(row.pcEntries)}</div>}
                  {showMob && <div className="flex flex-col gap-2">{renderEntries(row.mobEntries)}</div>}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Floating Quick-Tag FAB */}
      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={handleQuickAdd}
        title="Добавить тег-блок"
        className="fixed right-4 bottom-24 z-20 w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-400 to-sky-400 text-[#09090d] flex items-center justify-center shadow-lg shadow-indigo-500/40"
      >
        <Plus className="w-7 h-7 stroke-[2.5]" />
      </motion.button>
    </div>
  );
};

const TimelineBlockCard: React.FC<{
  item: ActivityInterval;
  isPc: boolean;
  onTap: () => void;
}> = ({ item, isPc, onTap }) => {
  const durSec = Math.max(0, (item.endTs - item.startTs) / 1000);
  const color = item.color || '#818cf8';
  const isTag = item.track === 'tag';

  return (
    <button
      onClick={onTap}
      style={{
        backgroundColor: hexToRgba(color, isTag ? 0.19 : 0.12),
        borderColor: hexToRgba(color, isTag ? 0.42 : 0.25),
      }}
      className="w-full text-left rounded-2xl px-3.5 py-3 border active:scale-[0.98] transition-transform"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <span className="text-sm font-semibold text-zinc-100 truncate">{item.name}</span>
          {item.isAiUnreviewed && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/35 text-indigo-100 font-semibold shrink-0">
              AI
            </span>
          )}
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md shrink-0 ${
            isPc ? 'bg-sky-500/20 text-sky-200' : 'bg-emerald-500/20 text-emerald-200'
          }`}
        >
          {isPc ? <Monitor className="w-3 h-3" /> : <Smartphone className="w-3 h-3" />}
        </span>
      </div>
      <div className="text-xs text-zinc-300/85 mt-1 truncate">
        {formatTime(item.startTs)}–{formatTime(item.endTs)} · {formatDuration(durSec)}
        {item.detail ? ` · ${item.detail}` : ''}
      </div>
    </button>
  );
};
