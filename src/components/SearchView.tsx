import React, { useMemo, useState } from 'react';
import { Monitor, Search, Smartphone } from 'lucide-react';
import {
  ActivityInterval,
  DeviceFilter,
  DeviceInfo,
  TimelineTrack,
} from '../types/chronolens';
import { searchActivities } from '../services/analyticsEngine';
import { formatDateStr, formatDuration, formatTime } from '../lib/format';

interface SearchViewProps {
  activities: ActivityInterval[];
  deviceFilter: DeviceFilter;
  devices: DeviceInfo[];
}

export const SearchView: React.FC<SearchViewProps> = ({
  activities,
  deviceFilter,
  devices,
}) => {
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<TimelineTrack[]>(['app', 'tag']);

  const result = useMemo(
    () => searchActivities({ query, tracks, limit: 120 }, activities, deviceFilter, devices),
    [query, tracks, activities, deviceFilter, devices]
  );

  const toggleTrack = (t: TimelineTrack) => {
    setTracks((prev) =>
      prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]
    );
  };

  return (
    <div className="flex flex-col gap-3 pb-16">
      <div className="glass-panel rounded-2xl p-3 flex flex-col gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск приложений, тегов, заметок..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400"
          />
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">
            {(['app', 'tag'] as TimelineTrack[]).map((t) => (
              <button
                key={t}
                onClick={() => toggleTrack(t)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border ${
                  tracks.includes(t)
                    ? 'bg-indigo-500/25 border-indigo-400/35 text-indigo-100'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
                }`}
              >
                {t === 'app' ? 'Приложения' : 'Теги'}
              </button>
            ))}
          </div>
          <span className="text-[10.5px] text-zinc-400 tabular-nums">
            {result.total} зап. · {formatDuration(result.totalDurationSec)}
          </span>
        </div>
      </div>

      <div className="glass-card rounded-2xl divide-y divide-white/[0.05] overflow-hidden">
        {result.items.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">Ничего не найдено</div>
        ) : (
          result.items.map((item) => {
            const isPc = item.devicePlatform === 'windows';
            return (
              <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color || '#818cf8' }}
                    />
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {item.name}
                    </span>
                    <span
                      className={`inline-flex items-center px-1 py-0.5 rounded text-[9px] ${
                        isPc ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {isPc ? <Monitor className="w-2.5 h-2.5" /> : <Smartphone className="w-2.5 h-2.5" />}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                    {formatDateStr(new Date(item.startTs))} · {formatTime(item.startTs)}–
                    {formatTime(item.endTs)}
                    {item.detail ? ` · ${item.detail}` : ''}
                  </div>
                </div>
                <span className="text-xs font-semibold text-zinc-300 tabular-nums shrink-0">
                  {formatDuration((item.endTs - item.startTs) / 1000)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
