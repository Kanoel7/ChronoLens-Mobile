import React, { useState } from 'react';
import {
  ChevronRight,
  Cloud,
  Laptop,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Tag,
  Wifi,
} from 'lucide-react';
import {
  DeviceInfo,
  MobileSettings,
  SyncResult,
} from '../types/chronolens';
import { formatRelativeSync } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';
import { parsePairingInput } from '../services/syncProtocol';

interface SyncMoreViewProps {
  settings: MobileSettings;
  devices: DeviceInfo[];
  syncing: boolean;
  lastSyncResult: SyncResult | null;
  onUpdateSettings: (next: MobileSettings) => void;
  onSignInGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncGoogleDrive: () => void;
  onTestAndSyncLan: (hostUrl?: string, pairToken?: string) => void;
  onOpenSubView: (sub: 'tags' | 'search' | 'settings') => void;
}

export const SyncMoreView: React.FC<SyncMoreViewProps> = ({
  settings,
  devices,
  syncing,
  lastSyncResult,
  onUpdateSettings,
  onSignInGoogleDrive,
  onDisconnectGoogleDrive,
  onSyncGoogleDrive,
  onTestAndSyncLan,
  onOpenSubView,
}) => {
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [pairStatus, setPairStatus] = useState<string | null>(null);
  const [showDriveSetup, setShowDriveSetup] = useState(!settings.googleDrive.connected);

  const handleApplyPairing = () => {
    const parsed = parsePairingInput(pairCodeInput);
    if (!parsed) {
      setPairStatus('Неверный формат кода. Скопируй строку спаривания из ChronoLens на ПК.');
      return;
    }
    const next: MobileSettings = {
      ...settings,
      googleDrive: parsed.googleClientId
        ? { ...settings.googleDrive, clientId: parsed.googleClientId }
        : settings.googleDrive,
      lanSync: {
        ...settings.lanSync,
        enabled: true,
        hostUrl: parsed.hostUrl,
        pairToken: parsed.pairToken,
        pcName: parsed.pcName,
      },
    };
    onUpdateSettings(next);
    setPairCodeInput('');
    setPairStatus(`Привязано к ${parsed.pcName} (${parsed.hostUrl})`);
    onTestAndSyncLan(parsed.hostUrl, parsed.pairToken);
  };

  return (
    <div className="flex flex-col gap-3.5 pb-28">
      {/* Google Drive Cloud Sync Card */}
      <div className="glass-card-accent rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/25 border border-indigo-400/35 flex items-center justify-center">
              <Cloud className="w-4 h-4 text-indigo-200" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Google Drive Sync</div>
              <div className="text-[10.5px] text-zinc-300">
                {settings.googleDrive.connected
                  ? settings.googleDrive.email || 'Подключено'
                  : 'Бесплатная облачная синхронизация'}
              </div>
            </div>
          </div>

          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              settings.googleDrive.connected
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-white/[0.06] text-zinc-400'
            }`}
          >
            {settings.googleDrive.connected ? '● Активно' : 'Не подкл.'}
          </span>
        </div>

        {settings.googleDrive.connected ? (
          <>
            <div className="text-[11px] text-zinc-300">
              Папка <span className="font-mono text-white">ChronoLens/</span> ·{' '}
              {formatRelativeSync(settings.googleDrive.lastSyncAt)}
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={syncing}
                onClick={() => {
                  hapticTap('medium');
                  onSyncGoogleDrive();
                }}
                className="flex-1 py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Синхронизировать Drive
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDisconnectGoogleDrive();
                }}
                className="px-3 py-2 rounded-xl bg-white/[0.07] text-zinc-300 text-xs font-medium"
              >
                Выйти
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            {showDriveSetup && (
              <label className="flex flex-col gap-1 text-[10.5px] text-zinc-300">
                Google OAuth Client ID (один и тот же для ПК и Android)
                <input
                  type="text"
                  value={settings.googleDrive.clientId}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      googleDrive: { ...settings.googleDrive, clientId: e.target.value },
                    })
                  }
                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                  className="px-3 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
                />
              </label>
            )}
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  hapticTap('medium');
                  if (!showDriveSetup) setShowDriveSetup(true);
                  else onSignInGoogleDrive();
                }}
                className="flex-1 py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold active:scale-[0.98]"
              >
                Войти через Google
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Direct Wi-Fi LAN Sync Card (Zero Cloud Config!) */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/18 border border-emerald-400/30 flex items-center justify-center">
              <Wifi className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <div className="text-xs font-bold text-zinc-100">Прямой Wi-Fi Sync с ПК</div>
              <div className="text-[10.5px] text-zinc-400">
                Мгновенный обмен по домашнему Wi-Fi без облака
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={pairCodeInput}
            onChange={(e) => setPairCodeInput(e.target.value)}
            placeholder="Вставь код спаривания (chronolens://pair?...)"
            className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-emerald-400 font-mono"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={settings.lanSync.hostUrl}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  lanSync: { ...settings.lanSync, hostUrl: e.target.value },
                })
              }
              placeholder="http://192.168.1.x:43821"
              className="px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-200 outline-none font-mono"
            />
            <input
              type="password"
              value={settings.lanSync.pairToken}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  lanSync: { ...settings.lanSync, pairToken: e.target.value },
                })
              }
              placeholder="Токен ПК"
              className="px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-200 outline-none font-mono"
            />
          </div>

          <div className="flex gap-2">
            {pairCodeInput.trim() ? (
              <button
                onClick={handleApplyPairing}
                className="flex-1 py-2 rounded-xl bg-emerald-500 text-[#09090d] text-xs font-bold active:scale-[0.98]"
              >
                Привязать и синхронизировать
              </button>
            ) : (
              <button
                disabled={syncing}
                onClick={() => {
                  hapticTap('medium');
                  onTestAndSyncLan();
                }}
                className="flex-1 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Синхронизировать по Wi-Fi
              </button>
            )}
          </div>

          {pairStatus && <div className="text-[11px] text-emerald-300">{pairStatus}</div>}
          {settings.lanSync.lastSyncAt && (
            <div className="text-[10.5px] text-zinc-500">
              Последний Wi-Fi обмен: {formatRelativeSync(settings.lanSync.lastSyncAt)}
            </div>
          )}
        </div>
      </div>

      {/* Last Sync Result Toast */}
      {lastSyncResult && (
        <div
          className={`glass-card rounded-2xl p-3 text-xs ${
            lastSyncResult.ok
              ? 'border-emerald-400/30 text-emerald-200'
              : 'border-rose-400/30 text-rose-200'
          }`}
        >
          {lastSyncResult.ok
            ? `Готово! Отправлено дней: ${lastSyncResult.uploadedDays}, получено дней: ${lastSyncResult.downloadedDays} (${lastSyncResult.importedIntervals} записей).`
            : `Ошибка синхронизации: ${lastSyncResult.error}`}
        </div>
      )}

      {/* Linked Devices List */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="text-xs font-semibold text-zinc-100 mb-2">Связанные устройства</div>
        <div className="flex flex-col divide-y divide-white/[0.06]">
          {devices.map((d) => {
            const isPc = d.platform === 'windows';
            return (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-2 first:pt-0 last:pb-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      isPc ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {isPc ? <Laptop className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100 truncate">{d.name}</div>
                    <div className="text-[10px] text-zinc-500">
                      {d.id === settings.deviceId ? 'Это устройство · ' : ''}
                      {formatRelativeSync(d.lastSyncAt)}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-md font-medium ${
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

      {/* Extra Desktop-Parity Sections (Tags, Search, Settings) */}
      <div className="glass-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('tags');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between active:bg-white/[0.04]"
        >
          <span className="flex items-center gap-3 text-xs font-semibold text-zinc-100">
            <Tag className="w-4 h-4 text-indigo-300" />
            Теги и авто-правила
          </span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>

        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('search');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between active:bg-white/[0.04]"
        >
          <span className="flex items-center gap-3 text-xs font-semibold text-zinc-100">
            <Search className="w-4 h-4 text-sky-300" />
            Поиск по всей истории
          </span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>

        <button
          onClick={() => {
            hapticTap('light');
            onOpenSubView('settings');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between active:bg-white/[0.04]"
        >
          <span className="flex items-center gap-3 text-xs font-semibold text-zinc-100">
            <Settings className="w-4 h-4 text-emerald-300" />
            Настройки AI и трекера
          </span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
      </div>
    </div>
  );
};
