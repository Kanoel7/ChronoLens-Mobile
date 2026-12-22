import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { MobileSettings, SyncResult } from '../types/chronolens';
import { formatRelativeSync } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';
import { parseGoogleCredentialsJson } from '../services/googleDriveSync';

interface SyncSetupViewProps {
  settings: MobileSettings;
  syncing: boolean;
  lastSyncResult: SyncResult | null;
  onUpdateSettings: (next: MobileSettings) => void;
  onSignInGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncGoogleDrive: () => void;
}

export const SyncSetupView: React.FC<SyncSetupViewProps> = ({
  settings,
  syncing,
  lastSyncResult,
  onUpdateSettings,
  onSignInGoogleDrive,
  onDisconnectGoogleDrive,
  onSyncGoogleDrive,
}) => {
  const [showGoogleGuide, setShowGoogleGuide] = useState(!settings.googleDrive.clientId);
  const [jsonHint, setJsonHint] = useState<string | null>(null);

  const handleClientIdChange = (val: string) => {
    const parsed = parseGoogleCredentialsJson(val);
    if (parsed?.clientId) {
      onUpdateSettings({
        ...settings,
        googleDrive: {
          ...settings.googleDrive,
          clientId: parsed.clientId,
          clientSecret: parsed.clientSecret || settings.googleDrive.clientSecret,
        },
      });
      setJsonHint('JSON распознан — Client ID и Client Secret заполнены автоматически!');
      return;
    }
    setJsonHint(null);
    onUpdateSettings({
      ...settings,
      googleDrive: { ...settings.googleDrive, clientId: val },
    });
  };

  return (
    <div className="flex flex-col gap-4 pb-16">
      {/* Last Sync Result Toast */}
      {lastSyncResult && (
        <div
          className={`glass-card rounded-2xl p-3.5 text-xs leading-relaxed ${
            lastSyncResult.ok
              ? 'border-emerald-400/35 text-emerald-200 bg-emerald-500/10'
              : 'border-rose-400/35 text-rose-200 bg-rose-500/10'
          }`}
        >
          {lastSyncResult.ok
            ? `Готово! Отправлено дней: ${lastSyncResult.uploadedDays}, получено дней: ${lastSyncResult.downloadedDays} (${lastSyncResult.importedIntervals} записей).`
            : `Ошибка: ${lastSyncResult.error}`}
        </div>
      )}

      {/* Google Drive Cloud Sync (24/7) */}
      <div className="glass-card-accent rounded-2xl p-4 flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/25 border border-indigo-400/35 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <div className="text-[15px] font-bold text-white">Google Drive Sync</div>
              <div className="text-xs text-zinc-300 mt-0.5">
                {settings.googleDrive.connected
                  ? settings.googleDrive.email || 'Подключено'
                  : 'Бесплатная 24/7 синхронизация ПК ↔ Android'}
              </div>
            </div>
          </div>

          {settings.googleDrive.connected && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          )}
        </div>

        {settings.googleDrive.connected ? (
          <>
            <div className="rounded-xl bg-black/25 border border-white/[0.08] px-3.5 py-2.5 text-xs text-zinc-300 flex items-center justify-between">
              <span>
                Папка <span className="font-mono text-white">ChronoLens/</span>
              </span>
              <span className="text-zinc-400">
                {formatRelativeSync(settings.googleDrive.lastSyncAt)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={syncing}
                onClick={() => {
                  hapticTap('medium');
                  onSyncGoogleDrive();
                }}
                className="flex-1 py-3 rounded-xl bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Синхронизация...' : 'Синхронизировать сейчас'}
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDisconnectGoogleDrive();
                }}
                className="px-4 py-3 rounded-xl bg-white/[0.08] text-zinc-200 text-xs font-semibold"
              >
                Выйти
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Collapsible mini-tutorial */}
            <button
              onClick={() => setShowGoogleGuide((v) => !v)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-between text-xs font-semibold text-indigo-100"
            >
              <span>Где взять Client ID и Client Secret? (2 мин)</span>
              {showGoogleGuide ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {showGoogleGuide && (
              <div className="rounded-xl bg-black/35 border border-white/[0.09] p-3.5 text-xs text-zinc-200 space-y-2 leading-relaxed">
                <p className="text-zinc-400">
                  Это бесплатный личный ключ для твоего Google Диска (не Google Authenticator). Один и тот же ключ работает сразу и на телефоне, и на ПК:
                </p>
                <ol className="space-y-1.5 list-decimal list-inside">
                  <li>Открой <strong>Google Cloud Console</strong> и создай проект (например, <span className="font-mono">ChronoLens</span>).</li>
                  <li>В <strong>APIs &amp; Services → Library</strong> найди <strong>Google Drive API</strong> и нажми <strong>Enable</strong>.</li>
                  <li>В <strong>OAuth consent screen</strong> выбери <strong>External</strong> и добавь свой Gmail в <strong>Test users</strong>.</li>
                  <li>В <strong>Credentials → Create Credentials → OAuth client ID</strong> выбери тип <strong>Desktop app</strong>.</li>
                  <li>Скопируй <strong>Client ID</strong> и <strong>Client Secret</strong> (или просто вставь содержимое скачанного JSON в первое поле).</li>
                </ol>
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500/25 border border-indigo-400/35 text-indigo-100 font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Открыть Google Cloud Console
                </a>
              </div>
            )}

            <label className="flex flex-col gap-1.5 text-xs text-zinc-200">
              <span>Google OAuth Client ID (или вставь весь JSON)</span>
              <input
                type="text"
                value={settings.googleDrive.clientId}
                onChange={(e) => handleClientIdChange(e.target.value)}
                placeholder="1234567890-xxxx.apps.googleusercontent.com"
                className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs text-zinc-200">
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                Google Client Secret (для Desktop app ключа)
              </span>
              <input
                type="password"
                value={settings.googleDrive.clientSecret}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    googleDrive: { ...settings.googleDrive, clientSecret: e.target.value },
                  })
                }
                placeholder="GOCSPX-..."
                className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
              />
            </label>

            {jsonHint && (
              <div className="text-xs text-emerald-300 px-1">{jsonHint}</div>
            )}

            <button
              disabled={syncing || !settings.googleDrive.clientId.trim()}
              onClick={() => {
                hapticTap('medium');
                onSignInGoogleDrive();
              }}
              className="w-full py-3 rounded-xl bg-indigo-500 text-white text-sm font-bold active:scale-[0.98] disabled:opacity-45"
            >
              Войти через Google
            </button>
          </div>
        )}
      </div>

      {/* Info note */}
      <div className="glass-card rounded-2xl p-3.5 text-xs text-zinc-400 leading-relaxed">
        Все файлы хранятся только в твоём личном Google Диске в папке{' '}
        <span className="font-mono text-zinc-200">ChronoLens/</span>. Введи те же{' '}
        <strong className="text-zinc-200">Client ID</strong> и{' '}
        <strong className="text-zinc-200">Client Secret</strong> в ChronoLens на компьютере, чтобы видеть статистику ПК и телефона вместе.
      </div>
    </div>
  );
};
