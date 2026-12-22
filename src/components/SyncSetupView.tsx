import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { MobileSettings, SyncResult } from '../types/chronolens';
import { formatRelativeSync } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';
import { getGoogleAuthMode, parseGoogleCredentialsJson } from '../services/googleDriveSync';

interface SyncSetupViewProps {
  settings: MobileSettings;
  syncing: boolean;
  syncProgress?: string | null;
  lastSyncResult: SyncResult | null;
  onUpdateSettings: (next: MobileSettings) => void;
  onSignInGoogleDrive: () => void;
  onSwitchToBuiltinDrive?: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncGoogleDrive: () => void;
}

export const SyncSetupView: React.FC<SyncSetupViewProps> = ({
  settings,
  syncing,
  syncProgress,
  lastSyncResult,
  onUpdateSettings,
  onSignInGoogleDrive,
  onSwitchToBuiltinDrive,
  onDisconnectGoogleDrive,
  onSyncGoogleDrive,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(Boolean(settings.googleDrive.clientId));
  const [jsonHint, setJsonHint] = useState<string | null>(null);

  const usingCustomKey = Boolean(settings.googleDrive.clientId.trim());
  const authMode = getGoogleAuthMode(settings.googleDrive.clientId);

  const formatResultText = (r: SyncResult): string => {
    const up = `${r.uploadedDays} дн${r.uploadedArchives ? ` + ${r.uploadedArchives} арх` : ''}`;
    const dn = `${r.downloadedDays} дн${r.downloadedArchives ? ` + ${r.downloadedArchives} арх` : ''}`;
    const extras: string[] = [];
    if (r.skippedFiles) extras.push(`без изменений: ${r.skippedFiles}`);
    if (r.failedFiles) extras.push(`повторить: ${r.failedFiles}`);
    return `Готово! Отправлено: ${up}, получено: ${dn} (${r.importedIntervals} записей)${extras.length ? ` · ${extras.join(', ')}` : ''}.`;
  };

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
            ? formatResultText(lastSyncResult)
            : `Ошибка: ${lastSyncResult.error}`}
        </div>
      )}

      {/* Main 1-Click Google Drive Cloud Sync Card */}
      <div className="glass-card-accent rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/25 border border-indigo-400/35 flex items-center justify-center shrink-0">
              <Cloud className="w-6 h-6 text-indigo-200" />
            </div>
            <div>
              <div className="text-base font-bold text-white">Google Drive Sync</div>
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
                {syncing && syncProgress
                  ? syncProgress
                  : formatRelativeSync(settings.googleDrive.lastSyncAt)}
              </span>
            </div>

            {authMode === 'custom-byok' && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 p-3 text-xs text-amber-100 flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    Подключено через старый/свой OAuth-ключ. Чтобы ПК и телефон точно видели одну
                    папку Google Диска, переключи оба устройства на встроенный вход ChronoLens.
                  </span>
                </div>
                {onSwitchToBuiltinDrive && (
                  <button
                    disabled={syncing}
                    onClick={() => {
                      hapticTap('medium');
                      onSwitchToBuiltinDrive();
                    }}
                    className="w-full py-2 rounded-lg bg-amber-400/25 border border-amber-300/40 text-amber-50 font-semibold text-xs active:scale-[0.98] disabled:opacity-50"
                  >
                    Переключить на встроенный вход
                  </button>
                )}
              </div>
            )}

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
                {syncing ? syncProgress || 'Синхронизация...' : 'Синхронизировать сейчас'}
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
            <p className="text-xs text-zinc-200/90 leading-relaxed">
              Войди в один и тот же Google-аккаунт на телефоне и на компьютере — ChronoLens
              автоматически объединит всю статистику, теги и AI-правила через папку{' '}
              <span className="font-mono text-white">ChronoLens/</span> на твоём Google Диске.
            </p>

            <button
              disabled={syncing}
              onClick={() => {
                hapticTap('medium');
                onSignInGoogleDrive();
              }}
              className="w-full py-3.5 rounded-xl bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 shadow-lg shadow-indigo-500/20"
            >
              {syncing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Подключение...
                </>
              ) : (
                <>
                  <Cloud className="w-4 h-4" />
                  Войти через Google
                </>
              )}
            </button>

            {usingCustomKey && (
              <div className="text-[11px] text-amber-200/90 flex items-center justify-between gap-2 px-1">
                <span>Используется свой OAuth ключ (режим разработчика)</span>
                <button
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      googleDrive: { ...settings.googleDrive, clientId: '', clientSecret: '' },
                    })
                  }
                  className="underline text-indigo-200 font-semibold shrink-0"
                >
                  Сбросить
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Privacy guarantee card */}
      <div className="glass-card rounded-2xl p-3.5 flex items-start gap-3 text-xs text-zinc-300 leading-relaxed">
        <ShieldCheck className="w-4.5 h-4.5 text-emerald-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-zinc-100">Приватность:</strong> доступ ограничен только папкой{' '}
          <span className="font-mono text-zinc-100">ChronoLens/</span> (<span className="font-mono">drive.file</span>). Приложение не видит и не имеет доступа ни к каким другим твоим файлам на Google Диске.
        </div>
      </div>

      {/* Optional Advanced BYOK section (hidden by default for normal users!) */}
      {!settings.googleDrive.connected && (
        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-3">
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-zinc-400"
          >
            <span>Для продвинутых: использовать свой OAuth ключ</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {showAdvanced && (
            <div className="flex flex-col gap-2.5 pt-1">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Обычным пользователям эти поля заполнять <strong>не нужно</strong> — просто оставь их пустыми и нажми «Войти через Google» выше.
              </p>

              <label className="flex flex-col gap-1 text-xs text-zinc-300">
                <span>Custom Client ID (или вставь JSON)</span>
                <input
                  type="text"
                  value={settings.googleDrive.clientId}
                  onChange={(e) => handleClientIdChange(e.target.value)}
                  placeholder="Оставь пустым для стандартного входа"
                  className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-indigo-300" />
                  Custom Client Secret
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
                  className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400 font-mono"
                />
              </label>

              {jsonHint && <div className="text-xs text-emerald-300">{jsonHint}</div>}

              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-indigo-300 font-medium pt-0.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Google Cloud Console
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
