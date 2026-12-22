import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpCircle, Monitor, RefreshCw, Smartphone } from 'lucide-react';
import { DeviceFilter } from '../types/chronolens';
import { hapticTap } from '../services/nativeBridge';

interface AppHeaderProps {
  deviceFilter: DeviceFilter;
  onChangeDevice: (next: DeviceFilter) => void;
  showDeviceSwitcher: boolean;
  syncing: boolean;
  syncConnected: boolean;
  onTapSyncPill: () => void;
  updateVersion?: string | null;
  onTapUpdatePill?: () => void;
  subViewTitle?: string | null;
  onBack?: () => void;
}

const DEVICES: Array<{ id: DeviceFilter; label: string; icon?: React.ReactNode }> = [
  { id: 'android', label: 'Android', icon: <Smartphone className="w-4 h-4" /> },
  { id: 'pc', label: 'ПК', icon: <Monitor className="w-4 h-4" /> },
  { id: 'all', label: 'Все' },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  deviceFilter,
  onChangeDevice,
  showDeviceSwitcher,
  syncing,
  syncConnected,
  onTapSyncPill,
  updateVersion,
  onTapUpdatePill,
  subViewTitle,
  onBack,
}) => {
  return (
    <header className="shrink-0 safe-top px-4 pb-2 bg-[#09090d]/70 backdrop-blur-xl border-b border-white/[0.05] z-20">
      <div className="h-12 flex items-center justify-between gap-2">
        {subViewTitle && onBack ? (
          <button
            onClick={() => {
              hapticTap('light');
              onBack();
            }}
            className="flex items-center gap-2.5 text-base font-semibold text-zinc-100 active:scale-95 transition-transform"
          >
            <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-lg text-zinc-200">
              ‹
            </span>
            <span>{subViewTitle}</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-400 to-sky-400 flex items-center justify-center shadow-md shadow-indigo-500/30">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-[#09090d]" />
            </div>
            <span className="text-[17px] font-bold tracking-tight text-zinc-100">
              ChronoLens
            </span>
          </div>
        )}

        <div className="flex items-center gap-2">
          {updateVersion && onTapUpdatePill && (
            <button
              onClick={() => {
                hapticTap('medium');
                onTapUpdatePill();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-xs font-semibold text-indigo-100 active:scale-95 transition-transform"
            >
              <ArrowUpCircle className="w-4 h-4 text-indigo-300" />
              <span>v{updateVersion}</span>
            </button>
          )}
          <button
            onClick={() => {
              hapticTap('light');
              onTapSyncPill();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] active:scale-95 border border-white/[0.08] text-xs font-medium text-zinc-200 transition-transform"
          >
            {syncing ? (
              <RefreshCw className="w-3.5 h-3.5 text-indigo-300 animate-spin" />
            ) : (
              <span
                className={`w-2 h-2 rounded-full ${
                  syncConnected
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                    : 'bg-amber-400'
                }`}
              />
            )}
            <span>{syncing ? 'Синхр...' : syncConnected ? 'Sync OK' : 'Sync'}</span>
          </button>
        </div>
      </div>

      {showDeviceSwitcher && !subViewTitle && (
        <div className="mt-1.5 grid grid-cols-3 p-1 rounded-2xl bg-white/[0.045] border border-white/[0.075] relative">
          {DEVICES.map((d) => {
            const active = deviceFilter === d.id;
            return (
              <button
                key={d.id}
                onClick={() => {
                  hapticTap('light');
                  onChangeDevice(d.id);
                }}
                className={`relative z-10 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                  active ? 'text-indigo-50' : 'text-zinc-400'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="devicePill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-indigo-500/25 border border-indigo-400/35 shadow-sm -z-10"
                  />
                )}
                {d.icon}
                <span>{d.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
