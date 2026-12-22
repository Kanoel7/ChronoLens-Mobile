import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import { MobileSettings, SyncResult } from '../types/chronolens';
import { formatRelativeSync } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';
import { parsePairingInput } from '../services/syncProtocol';

interface SyncSetupViewProps {
  settings: MobileSettings;
  syncing: boolean;
  lastSyncResult: SyncResult | null;
  onUpdateSettings: (next: MobileSettings) => void;
  onSignInGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncGoogleDrive: () => void;
  onTestAndSyncLan: (hostUrl?: string, pairToken?: string) => void;
}

export const SyncSetupView: React.FC<SyncSetupViewProps> = ({
  settings,
  syncing,
  lastSyncResult,
  onUpdateSettings,
  onSignInGoogleDrive,
  onDisconnectGoogleDrive,
  onSyncGoogleDrive,
  onTestAndSyncLan,
}) => {
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [pairStatus, setPairStatus] = useState<string | null>(null);
  const [showGoogleGuide, setShowGoogleGuide] = useState(false);

  const handleApplyPairing = () => {
    const parsed = parsePairingInput(pairCodeInput);
    if (!parsed) {
      setPairStatus('Неверный формат кода. Скопируй ссылку chronolens://pair?... из ChronoLens на ПК.');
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
    setPairStatus(`Привязано к ${parsed.pcName}! Идёт обмен...`);
    onTestAndSyncLan(parsed.hostUrl, parsed.pairToken);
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

      {/* 1. Direct Wi-Fi LAN Sync (Recommended fastest start!) */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-sm font-bold text-zinc-100">Прямой Wi-Fi Sync с ПК</div>
              <div className="text-xs text-zinc-400">
                Самый простой способ — без облака и регистраций
              </div>
            </div>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold shrink-0">
            30 сек
          </span>
        </div>

        <ol className="text-xs text-zinc-300 space-y-1 bg-white/[0.03] rounded-xl p-3 border border-white/[0.06]">
          <li>1. На ПК открой <strong>ChronoLens → Settings → Mobile Sync</strong>.</li>
          <li>2. Нажми <strong>Copy Code</strong> и перешли строку себе на телефон.</li>
          <li>3. Вставь её ниже и нажми кнопку синхронизации.</li>
        </ol>

        <input
          type="text"
          value={pairCodeInput}
          onChange={(e) => setPairCodeInput(e.target.value)}
          placeholder="Вставь chronolens://pair?..."
          className="px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-emerald-400 font-mono"
        />

        {settings.lanSync.hostUrl && (
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>
              ПК: <strong className="text-zinc-200">{settings.lanSync.pcName || settings.lanSync.hostUrl}</strong>
            </span>
            <span>{formatRelativeSync(settings.lanSync.lastSyncAt)}</span>
          </div>
        )}

        {pairCodeInput.trim() ? (
          <button
            onClick={() => {
              hapticTap('medium');
              handleApplyPairing();
            }}
            className="w-full py-3 rounded-xl bg-emerald-500 text-[#09090d] text-sm font-bold active:scale-[0.98]"
          >
            Привязать и синхронизировать
          </button>
        ) : (
          <button
            disabled={syncing || !settings.lanSync.hostUrl}
            onClick={() => {
              hapticTap('medium');
              onTestAndSyncLan();
            }}
            className="w-full py-3 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-40"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {settings.lanSync.hostUrl ? 'Синхронизировать по Wi-Fi' : 'Сначала вставь код с ПК выше'}
          </button>
        )}

        {pairStatus && <div className="text-xs text-emerald-300">{pairStatus}</div>}
      </div>

      {/* 2. Google Drive Cloud Sync (with built-in beginner-friendly guide!) */}
      <div className="glass-card-accent rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/25 border border-indigo-400/35 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Google Drive Sync (24/7)</div>
              <div className="text-xs text-zinc-300">
                {settings.googleDrive.connected
                  ? settings.googleDrive.email || 'Подключено'
                  : 'Бесплатно через твой Google Диск'}
              </div>
            </div>
          </div>

          {settings.googleDrive.connected && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          )}
        </div>

        {settings.googleDrive.connected ? (
          <>
            <div className="text-xs text-zinc-300">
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
                className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                Синхронизировать Drive
              </button>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDisconnectGoogleDrive();
                }}
                className="px-3.5 py-2.5 rounded-xl bg-white/[0.08] text-zinc-200 text-xs font-semibold"
              >
                Выйти
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2.5">
            {/* Collapsible mini-tutorial: where to get Google Client ID */}
            <button
              onClick={() => {
                hapticTap('light');
                setShowGoogleGuide((v) => !v);
              }}
              className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-between text-xs font-semibold text-indigo-100"
            >
              <span>Где взять Google OAuth Client ID? (инструкция за 2 мин)</span>
              {showGoogleGuide ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {showGoogleGuide && (
              <div className="rounded-xl bg-black/35 border border-white/[0.09] p-3.5 text-xs text-zinc-200 space-y-2 leading-relaxed">
                <p className="text-zinc-400">
                  Это НЕ приложение Google Authenticator — это бесплатный ключ доступа к твоему личному Google Диску (Google требует его у всех open-source приложений без платного сервера):
                </p>
                <ol className="space-y-1.5 list-decimal list-inside">
                  <li>Открой <strong>Google Cloud Console</strong> (кнопка ниже) и создай новый проект (например, <span className="font-mono">ChronoLens</span>).</li>
                  <li>В меню <strong>APIs & Services → Library</strong> найди <strong>Google Drive API</strong> и нажми <strong>Enable</strong>.</li>
                  <li>В <strong>OAuth consent screen</strong> выбери <strong>External</strong> и добавь свой Gmail в <strong>Test users</strong>.</li>
                  <li>В <strong>Credentials → Create Credentials → OAuth client ID</strong> выбери тип <strong>Desktop app</strong> и скопируй длинный <strong>Client ID</strong> (заканчивается на <span className="font-mono">.apps.googleusercontent.com</span>).</li>
                  <li>Вставь этот же ID сюда и в ChronoLens на ПК (если вставишь на ПК, он даже передастся сюда сам через код Wi-Fi спаривания!).</li>
                </ol>
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/25 border border-indigo-400/35 text-indigo-100 font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Открыть Google Cloud Console
                </a>
              </div>
            )}

            <label className="flex flex-col gap-1.5 text-xs text-zinc-200">
              Google OAuth Client ID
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
                className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
              />
            </label>

            <button
              onClick={() => {
                hapticTap('medium');
                onSignInGoogleDrive();
              }}
              className="w-full py-3 rounded-xl bg-indigo-500 text-white text-sm font-bold active:scale-[0.98]"
            >
              Войти через Google
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
