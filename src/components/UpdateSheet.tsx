import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpCircle, Download, ShieldAlert, X } from 'lucide-react';
import {
  DownloadProgressEvent,
  installMobileUpdate,
  MobileUpdateInfo,
  openInstallPermissionSettings,
} from '../services/updateService';
import { hapticTap } from '../services/nativeBridge';

interface UpdateSheetProps {
  open: boolean;
  info: MobileUpdateInfo | null;
  onClose: () => void;
}

export const UpdateSheet: React.FC<UpdateSheetProps> = ({ open, info, onClose }) => {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null);
  const [needsPerm, setNeedsPerm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !info) return null;

  const sizeMb = info.apkSizeBytes ? (info.apkSizeBytes / (1024 * 1024)).toFixed(1) : null;

  const handleInstall = async () => {
    if (!info.apkUrl) {
      setError('В этом релизе не найден .apk файл.');
      return;
    }
    hapticTap('medium');
    setDownloading(true);
    setError(null);
    setNeedsPerm(false);
    setProgress({ percent: 0, downloadedBytes: 0, totalBytes: info.apkSizeBytes || 0 });

    try {
      const res = await installMobileUpdate(
        info.apkUrl,
        info.apkFileName || `ChronoLens-v${info.latestVersion}.apk`,
        (evt) => setProgress(evt)
      );
      if (!res.ok) {
        if (res.needsPermission) setNeedsPerm(true);
        setError(res.error || 'Не удалось скачать обновление');
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={() => !downloading && onClose()}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 34 }}
        className="relative z-10 w-full max-w-md rounded-t-[28px] bg-[#13131b] border-t border-white/[0.1] p-5 safe-bottom shadow-2xl flex flex-col gap-3.5"
      >
        <div className="w-10 h-1 rounded-full bg-white/15 mx-auto" />

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/25 border border-indigo-400/35 flex items-center justify-center">
              <ArrowUpCircle className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Доступна версия v{info.latestVersion}
              </h3>
              <p className="text-[11px] text-zinc-400">
                Текущая: v{info.currentVersion}
                {sizeMb ? ` · ${sizeMb} МБ` : ''} · все данные сохранятся
              </p>
            </div>
          </div>
          {!downloading && (
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center text-zinc-400"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {info.releaseNotes && (
          <div className="max-h-40 overflow-y-auto no-scrollbar rounded-2xl bg-white/[0.04] border border-white/[0.07] p-3 text-[11.5px] text-zinc-300 whitespace-pre-wrap leading-relaxed">
            {info.releaseNotes}
          </div>
        )}

        {downloading && progress && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-indigo-200 font-medium">
              <span>Скачивание обновления...</span>
              <span className="tabular-nums">{progress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                style={{ width: `${Math.max(4, progress.percent)}%` }}
                className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-400 transition-all duration-150"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-400/30 p-3 text-xs text-amber-100 flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {needsPerm && (
              <button
                onClick={() => openInstallPermissionSettings()}
                className="py-2 rounded-xl bg-amber-400 text-[#09090d] text-xs font-bold"
              >
                Разрешить установку обновлений
              </button>
            )}
          </div>
        )}

        <button
          disabled={downloading}
          onClick={handleInstall}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-xs font-bold shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Скачивание...' : `Скачать и установить v${info.latestVersion}`}</span>
        </button>
      </motion.div>
    </div>
  );
};
