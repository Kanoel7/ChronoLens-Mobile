import React from 'react';
import {
  ArrowUpCircle,
  Cloud,
  Laptop,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Tag,
} from 'lucide-react';
import { DeviceInfo, MobileSettings } from '../types/chronolens';
import { MobileUpdateInfo } from '../services/updateService';
import { formatRelativeSync } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface SyncMoreViewProps {
  settings: MobileSettings;
  devices: DeviceInfo[];
  syncing: boolean;
  updateInfo: MobileUpdateInfo | null;
  onQuickSync: () => void;
  onOpenUpdateSheet: () => void;
  onOpenSubView: (sub: 'sync-setup' | 'tags' | 'search' | 'settings') => void;
}

export const SyncMoreView: React.FC<SyncMoreViewProps> = ({
  settings,
  devices,
  syncing,
  updateInfo,
  onQuickSync,
  onOpenUpdateSheet,
  onOpenSubView,
}) => {
  const driveConnected = settings.googleDrive.connected;
  const lanConnected = Boolean(settings.lanSync.hostUrl && settings.lanSync.pairToken);
  const anySync = driveConnected || lanConnected;
  const lastSync = settings.googleDrive.lastSyncAt || settings.lanSync.lastSyncAt;

  return (
    <div className="flex flex-col gap-4 pb-28">
      {/* Update Banner inside Menu too if available */}
      {updateInfo?.updateAvailable && (
        <button
          onClick={() => {
            hapticTap('medium');
            onOpenUpdateSheet();
          }}
          className="w-full text-left glass-card-accent rounded-2xl p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center shrink-0">
              <ArrowUpCircle className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">
                Доступна версия v{updateInfo.latestVersion}
              </div>
              <div className="text-xs text-indigo-200/80">Нажми, чтобы обновить приложение</div>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-indigo-500 text-white text-xs font-bold shrink-0">
            Обновить
          </span>
        </button>
      )}

      {/* Clean Sync Status Hero */}
      <div className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
              anySync
                ? 'bg-emerald-500/18 border-emerald-400/35 text-emerald-300'
                : 'bg-indigo-500/18 border-indigo-400/35 text-indigo-300'
            }`}
          >
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-zinc-100 truncate">{settings.deviceName}</div>
            <div className="text-xs text-zinc-400 truncate mt-0.5">
              {anySync
                ? `${driveConnected ? 'Google Drive' : 'Wi-Fi ПК'} · ${formatRelativeSync(lastSync)}`
                : 'Синхронизация с ПК не настроена'}
            </div>
          </div>
        </div>

        {anySync ? (
          <button
            disabled={syncing}
            onClick={() => {
              hapticTap('medium');
              onQuickSync();
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync
          </button>
        ) : (
          <button
            onClick={() => {
              hapticTap('light');
              onOpenSubView('sync-setup');
            }}
            className="px-3.5 py-2 rounded-xl bg-indigo-500 text-white text-xs font-bold shrink-0 active:scale-95"
          >
            Связать
          </button>
        )}
      </div>

      {/* Clean 2x2 Navigation Hub (no more cluttered forms on the main tab!) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('sync-setup');
          }}
          className="glass-card rounded-2xl p-4 text-left flex flex-col gap-3 active:scale-[0.97] transition-transform"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/18 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
            <RefreshCw className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[15px] font-bold text-zinc-100">Синхронизация</div>
            <div className="text-xs text-zinc-400 mt-0.5">Wi-Fi с ПК и Google Drive</div>
          </div>
        </button>

        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('tags');
          }}
          className="glass-card rounded-2xl p-4 text-left flex flex-col gap-3 active:scale-[0.97] transition-transform"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[15px] font-bold text-zinc-100">Теги и правила</div>
            <div className="text-xs text-zinc-400 mt-0.5">Категории и авто-теги</div>
          </div>
        </button>

        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('search');
          }}
          className="glass-card rounded-2xl p-4 text-left flex flex-col gap-3 active:scale-[0.97] transition-transform"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/18 border border-sky-400/30 flex items-center justify-center text-sky-300">
            <Search className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[15px] font-bold text-zinc-100">Поиск</div>
            <div className="text-xs text-zinc-400 mt-0.5">По всей истории</div>
          </div>
        </button>

        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('settings');
          }}
          className="glass-card rounded-2xl p-4 text-left flex flex-col gap-3 active:scale-[0.97] transition-transform"
        >
          <div className="w-10 h-10 rounded-xl bg-violet-500/18 border border-violet-400/30 flex items-center justify-center text-violet-300">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[15px] font-bold text-zinc-100">Настройки</div>
            <div className="text-xs text-zinc-400 mt-0.5">AI, права, обновления</div>
          </div>
        </button>
      </div>

      {/* Linked Devices Compact List */}
      <div className="glass-card rounded-2xl p-4">
        <div className="text-sm font-semibold text-zinc-100 mb-2.5">
          Устройства ({devices.length})
        </div>
        <div className="flex flex-col divide-y divide-white/[0.06]">
          {devices.map((d) => {
            const isPc = d.platform === 'windows';
            return (
              <div
                key={d.id}
                className="py-2.5 flex items-center justify-between gap-2 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      isPc ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {isPc ? <Laptop className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100 truncate">{d.name}</div>
                    <div className="text-xs text-zinc-400">
                      {d.id === settings.deviceId ? 'Этот телефон · ' : ''}
                      {formatRelativeSync(d.lastSyncAt)}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium ${
                    isPc ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {isPc ? 'Windows' : 'Android'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
