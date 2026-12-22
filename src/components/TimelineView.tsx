import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Monitor, Plus, Smartphone, Sparkles } from 'lucide-react';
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

interface TimelineRow {
  hour: number;
  label: string;
  pcItems: ActivityInterval[];
  mobItems: ActivityInterval[];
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
  // Build Vertical Flow rows by hour, preferring Tag blocks and showing App activity if untagged
  const rows = useMemo<TimelineRow[]>(() => {
    const sourceItems = timeline.tags.length > 0 ? timeline.tags : timeline.apps;
    const byHour = new Map<number, { pc: ActivityInterval[]; mob: ActivityInterval[] }>();

    for (const item of sourceItems) {
      const h = new Date(item.startTs).getHours();
      if (!byHour.has(h)) byHour.set(h, { pc: [], mob: [] });
      const bucket = byHour.get(h)!;
      if (item.devicePlatform === 'windows') bucket.pc.push(item);
      else bucket.mob.push(item);
    }

    // Also include untagged apps from the OTHER platform so PC & Android appear side by side!
    if (timeline.tags.length > 0) {
      for (const app of timeline.apps) {
        if (app.endTs - app.startTs < 3 * 60_000) continue; // ignore brief <3m switches
        const coveredByTag = timeline.tags.some(
          (t) =>
            t.devicePlatform === app.devicePlatform &&
            t.startTs <= app.startTs + 60_000 &&
            t.endTs >= app.endTs - 60_000
        );
        if (coveredByTag) continue;
        const h = new Date(app.startTs).getHours();
        if (!byHour.has(h)) byHour.set(h, { pc: [], mob: [] });
        const bucket = byHour.get(h)!;
        if (app.devicePlatform === 'windows') bucket.pc.push(app);
        else bucket.mob.push(app);
      }
    }

    return Array.from(byHour.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([hour, v]) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        pcItems: v.pc.sort((a, b) => a.startTs - b.startTs),
        mobItems: v.mob.sort((a, b) => a.startTs - b.startTs),
      }));
  }, [timeline]);

  const handleQuickAdd = () => {
    hapticTap('medium');
    const now = Date.now();
    onCreateBlock(now - 30 * 60_000, now);
  };

  return (
    <div className="flex flex-col gap-3 pb-28">
      {/* Date Navigation & AI Trigger */}
      <div className="glass-card rounded-2xl p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              hapticTap('light');
              onChangeDate(shiftDateStr(date, -1));
            }}
            className="w-8 h-8 rounded-xl bg-white/[0.05] active:scale-90 flex items-center justify-center text-zinc-300 transition-transform"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-semibold text-zinc-100 min-w-[116px] text-center">
            {formatPrettyDate(date)}
          </span>
          <button
            onClick={() => {
              hapticTap('light');
              onChangeDate(shiftDateStr(date, 1));
            }}
            className="w-8 h-8 rounded-xl bg-white/[0.05] active:scale-90 flex items-center justify-center text-zinc-300 transition-transform"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          disabled={aiRunning}
          onClick={() => {
            hapticTap('medium');
            onRunAiAutoTag();
          }}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-500/22 border border-indigo-400/30 text-[11px] font-semibold text-indigo-100 active:scale-95 disabled:opacity-50"
        >
          <Sparkles className={`w-3.5 h-3.5 text-indigo-300 ${aiRunning ? 'animate-spin' : ''}`} />
          <span>{aiRunning ? '...' : 'AI Теги'}</span>
        </button>
      </div>

      {/* Compact Day Summary Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="glass-card rounded-xl px-3 py-2">
          <div className="text-[10px] text-zinc-500">Активность</div>
          <div className="text-sm font-bold text-zinc-100 tabular-nums">
            {formatDuration(timeline.totalActiveSec)}
          </div>
        </div>
        <div className="glass-card rounded-xl px-3 py-2">
          <div className="text-[10px] text-zinc-500">Размечено</div>
          <div className="text-sm font-bold text-indigo-300 tabular-nums">
            {formatDuration(timeline.totalTaggedSec)}
          </div>
        </div>
        <div className="glass-card rounded-xl px-3 py-2">
          <div className="text-[10px] text-zinc-500">Блоков</div>
          <div className="text-sm font-bold text-emerald-300 tabular-nums">
            {timeline.tags.length}
          </div>
        </div>
      </div>

      {/* Vertical Flow Calendar Timeline */}
      {rows.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center flex flex-col items-center gap-2">
          <div className="text-sm font-semibold text-zinc-300">Пустой день</div>
          <div className="text-xs text-zinc-500 max-w-[240px]">
            За эту дату нет записей. Нажми «+», чтобы добавить блок тега вручную, или синхронизируй
            устройства.
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rows.map((row, rIdx) => {
            const showPc = deviceFilter !== 'android' && row.pcItems.length > 0;
            const showMob = deviceFilter !== 'pc' && row.mobItems.length > 0;
            if (!showPc && !showMob) return null;
            const dual = showPc && showMob;

            return (
              <motion.div
                key={row.hour}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(rIdx * 0.03, 0.25) }}
                className="grid grid-cols-[40px_1fr] gap-2 items-start"
              >
                <div className="text-[11px] font-medium text-zinc-500 pt-2 tabular-nums">
                  {row.label}
                </div>

                <div
                  className={`grid gap-2 ${
                    dual ? 'grid-cols-[1.25fr_0.95fr]' : 'grid-cols-1'
                  }`}
                >
                  {showPc && (
                    <div className="flex flex-col gap-1.5">
                      {row.pcItems.map((item) => (
                        <TimelineBlockCard
                          key={item.id}
                          item={item}
                          isPc
                          onTap={() => {
                            hapticTap('light');
                            if (item.track === 'tag') onEditBlock(item);
                            else onCreateBlock(item.startTs, item.endTs);
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {showMob && (
                    <div className="flex flex-col gap-1.5">
                      {row.mobItems.map((item) => (
                        <TimelineBlockCard
                          key={item.id}
                          item={item}
                          isPc={false}
                          onTap={() => {
                            hapticTap('light');
                            if (item.track === 'tag') onEditBlock(item);
                            else onCreateBlock(item.startTs, item.endTs);
                          }}
                        />
                      ))}
                    </div>
                  )}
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
        className="fixed right-4 bottom-24 z-20 w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-400 to-sky-400 text-[#09090d] flex items-center justify-center shadow-lg shadow-indigo-500/40"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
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
        backgroundColor: hexToRgba(color, isTag ? 0.17 : 0.1),
        borderColor: hexToRgba(color, isTag ? 0.38 : 0.22),
      }}
      className="w-full text-left rounded-2xl px-3 py-2.5 border active:scale-[0.98] transition-transform"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <span className="text-xs font-semibold text-zinc-100 truncate">{item.name}</span>
          {item.isAiUnreviewed && (
            <span className="text-[9px] px-1 py-0.5 rounded bg-indigo-500/30 text-indigo-200 font-semibold shrink-0">
              AI
            </span>
          )}
        </div>
        <span
          className={`inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-md shrink-0 ${
            isPc ? 'bg-sky-500/20 text-sky-200' : 'bg-emerald-500/20 text-emerald-200'
          }`}
        >
          {isPc ? <Monitor className="w-2.5 h-2.5" /> : <Smartphone className="w-2.5 h-2.5" />}
        </span>
      </div>
      <div className="text-[10.5px] text-zinc-300/80 mt-0.5 truncate">
        {formatTime(item.startTs)}–{formatTime(item.endTs)} · {formatDuration(durSec)}
        {item.detail ? ` · ${item.detail}` : ''}
      </div>
    </button>
  );
};
