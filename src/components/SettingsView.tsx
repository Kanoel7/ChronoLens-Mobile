import React from 'react';
import {
  ArrowUpCircle,
  BatteryCharging,
  Database,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { MobileSettings, UsagePermissionStatus } from '../types/chronolens';
import { MobileUpdateInfo } from '../services/updateService';
import { hapticTap } from '../services/nativeBridge';

interface SettingsViewProps {
  settings: MobileSettings;
  permission: UsagePermissionStatus | null;
  updateInfo: MobileUpdateInfo | null;
  checkingUpdate: boolean;
  onCheckUpdates: () => void;
  onOpenUpdateSheet: () => void;
  onUpdateSettings: (next: MobileSettings) => void;
  onOpenUsageSettings: () => void;
  onOpenBatterySettings: () => void;
  onHarvestNow: () => void;
  onSignInChatGpt: () => void;
  onDisconnectChatGpt: () => void;
  onLoadDemo: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  permission,
  updateInfo,
  checkingUpdate,
  onCheckUpdates,
  onOpenUpdateSheet,
  onUpdateSettings,
  onOpenUsageSettings,
  onOpenBatterySettings,
  onHarvestNow,
  onSignInChatGpt,
  onDisconnectChatGpt,
  onLoadDemo,
}) => {
  return (
    <div className="flex flex-col gap-3.5 pb-16">
      {/* Device Identity & Android Tracker */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <ShieldCheck className="w-4.5 h-4.5 text-emerald-300" />
          Android-трекер и разрешения
        </div>

        <label className="flex flex-col gap-1.5 text-xs text-zinc-300">
          Имя этого устройства (видно на ПК и в Drive)
          <input
            type="text"
            value={settings.deviceName}
            onChange={(e) => onUpdateSettings({ ...settings, deviceName: e.target.value })}
            className="px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-sm text-zinc-100 outline-none focus:border-indigo-400"
          />
        </label>

        <div className="flex items-center justify-between text-xs py-1">
          <span className="text-zinc-300">Доступ к UsageStats</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
              permission?.granted
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {permission?.granted ? 'Разрешено' : 'Требуется'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              hapticTap('light');
              onOpenUsageSettings();
            }}
            className="py-2 px-2.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-[11px] font-medium text-zinc-200 active:scale-95"
          >
            Usage Access
          </button>
          <button
            onClick={() => {
              hapticTap('light');
              onOpenBatterySettings();
            }}
            className="py-2 px-2.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1 active:scale-95"
          >
            <BatteryCharging className="w-3.5 h-3.5 text-emerald-300" />
            Фон (Батарея)
          </button>
        </div>

        <button
          onClick={() => {
            hapticTap('medium');
            onHarvestNow();
          }}
          className="py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-100 text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Обновить статистику Android сейчас
        </button>

        <label className="flex items-center justify-between text-xs text-zinc-300 pt-1">
          <span>Скрывать системный лаунчер / SystemUI</span>
          <input
            type="checkbox"
            checked={settings.ignoreSystemUi}
            onChange={(e) =>
              onUpdateSettings({ ...settings, ignoreSystemUi: e.target.checked })
            }
            className="accent-indigo-500 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between text-xs text-zinc-300 pt-0.5">
          <span>Мягкий тактильный отклик (вибрация)</span>
          <input
            type="checkbox"
            checked={settings.hapticsEnabled}
            onChange={(e) =>
              onUpdateSettings({ ...settings, hapticsEnabled: e.target.checked })
            }
            className="accent-indigo-500 w-4 h-4"
          />
        </label>
      </div>

      {/* AI Configuration */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <Sparkles className="w-4.5 h-4.5 text-indigo-300" />
          AI Auto-Tag & Period Recap
        </div>

        <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.05] border border-white/[0.08]">
          <button
            onClick={() => onUpdateSettings({ ...settings, aiMode: 'chatgpt-oauth' })}
            className={`py-1.5 rounded-lg text-[11px] font-semibold ${
              settings.aiMode === 'chatgpt-oauth'
                ? 'bg-indigo-500/30 text-indigo-100'
                : 'text-zinc-400'
            }`}
          >
            ChatGPT OAuth
          </button>
          <button
            onClick={() => onUpdateSettings({ ...settings, aiMode: 'api-key' })}
            className={`py-1.5 rounded-lg text-[11px] font-semibold ${
              settings.aiMode === 'api-key'
                ? 'bg-sky-500/25 text-sky-100'
                : 'text-zinc-400'
            }`}
          >
            API Key
          </button>
        </div>

        {settings.aiMode === 'chatgpt-oauth' ? (
          <div className="flex flex-col gap-2">
            <div className="text-[11px] text-zinc-400">
              {settings.chatGptConnected
                ? `Подключено: ${settings.chatGptEmail || 'ChatGPT Account'}`
                : 'Войди в свой аккаунт ChatGPT Plus/Pro — как в ChronoLens на ПК.'}
            </div>
            {settings.chatGptConnected ? (
              <button
                onClick={onDisconnectChatGpt}
                className="py-2 rounded-xl bg-white/[0.07] text-zinc-300 text-xs font-medium"
              >
                Отключить ChatGPT
              </button>
            ) : (
              <button
                onClick={() => {
                  hapticTap('medium');
                  onSignInChatGpt();
                }}
                className="py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold active:scale-[0.98]"
              >
                Войти через ChatGPT
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1">
                <KeyRound className="w-3 h-3" /> OpenAI / OpenRouter API Key
              </span>
              <input
                type="password"
                value={settings.aiApiKey}
                onChange={(e) => onUpdateSettings({ ...settings, aiApiKey: e.target.value })}
                placeholder="sk-..."
                className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
              Base URL
              <input
                type="text"
                value={settings.aiApiBaseUrl}
                onChange={(e) => onUpdateSettings({ ...settings, aiApiBaseUrl: e.target.value })}
                className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none font-mono"
              />
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
            AI Модель
            <input
              type="text"
              value={settings.aiModel}
              onChange={(e) => onUpdateSettings({ ...settings, aiModel: e.target.value })}
              className="px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none font-mono"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
            Язык Recap
            <select
              value={settings.recapLanguage}
              onChange={(e) => onUpdateSettings({ ...settings, recapLanguage: e.target.value })}
              className="px-2.5 py-2 rounded-xl bg-[#16161f] border border-white/[0.1] text-xs text-zinc-100 outline-none"
            >
              <option value="Russian">Русский</option>
              <option value="English">English</option>
              <option value="Ukrainian">Українська</option>
            </select>
          </label>
        </div>
      </div>

      {/* GitHub Releases Auto-Updater */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="w-4 h-4 text-indigo-300" />
            <div>
              <div className="text-sm font-bold text-zinc-100">Обновления (GitHub Releases)</div>
              <div className="text-xs text-zinc-400">
                Текущая версия: v{updateInfo?.currentVersion || '1.0.6'}
              </div>
            </div>
          </div>
          <button
            disabled={checkingUpdate}
            onClick={() => {
              hapticTap('light');
              onCheckUpdates();
            }}
            className="px-3 py-1.5 rounded-xl bg-white/[0.07] border border-white/[0.1] text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Проверка...' : 'Проверить'}
          </button>
        </div>

        {updateInfo && (
          <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3 py-2 text-[11px] text-zinc-300 flex items-center justify-between gap-2">
            <span>
              {updateInfo.error
                ? `Ошибка: ${updateInfo.error}`
                : updateInfo.updateAvailable
                  ? `Доступна новая версия v${updateInfo.latestVersion}!`
                  : `Установлена последняя версия (v${updateInfo.currentVersion}).`}
            </span>
            {updateInfo.updateAvailable && (
              <button
                onClick={() => {
                  hapticTap('medium');
                  onOpenUpdateSheet();
                }}
                className="px-2.5 py-1 rounded-lg bg-indigo-500 text-white text-[10.5px] font-bold shrink-0"
              >
                Обновить
              </button>
            )}
          </div>
        )}
      </div>

      {/* Testing / Demo Utilities */}
      <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-zinc-200">Демо-данные (ПК + Android)</div>
          <div className="text-[10.5px] text-zinc-500">
            Загрузить 14 дней синтетической истории для проверки графиков
          </div>
        </div>
        <button
          onClick={() => {
            hapticTap('medium');
            onLoadDemo();
          }}
          className="px-3 py-2 rounded-xl bg-white/[0.07] border border-white/[0.1] text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0"
        >
          <Database className="w-3.5 h-3.5" />
          Загрузить
        </button>
      </div>

      <div className="text-center text-xs text-zinc-500 pt-1">
        ChronoLens Android v{updateInfo?.currentVersion || '1.0.6'} · Device ID:{' '}
        <span className="font-mono">{settings.deviceId}</span>
      </div>
    </div>
  );
};
