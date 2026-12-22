import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Trash2, X } from 'lucide-react';
import { ActivityInterval, TagDefinition } from '../types/chronolens';
import { formatDateStr, formatTime, hexToRgba } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface TagBlockSheetProps {
  open: boolean;
  mode: 'create' | 'edit';
  startTs: number;
  endTs: number;
  block?: ActivityInterval | null;
  tags: TagDefinition[];
  onClose: () => void;
  onSave: (payload: {
    tagName: string;
    tagId: number | null;
    color: string;
    startTs: number;
    endTs: number;
    notes: string;
  }) => void;
  onDelete?: () => void;
}

function parseTimeOnDate(baseTs: number, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(baseTs);
  d.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
  return d.getTime();
}

export const TagBlockSheet: React.FC<TagBlockSheetProps> = ({
  open,
  mode,
  startTs,
  endTs,
  block,
  tags,
  onClose,
  onSave,
  onDelete,
}) => {
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [customName, setCustomName] = useState('');
  const [startStr, setStartStr] = useState('09:00');
  const [endStr, setEndStr] = useState('10:00');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && block) {
      setSelectedTagId(block.tagId);
      setCustomName(block.name);
      setStartStr(formatTime(block.startTs));
      setEndStr(formatTime(block.endTs));
      setNotes(block.detail || '');
    } else {
      const first = tags[0];
      setSelectedTagId(first?.id ?? null);
      setCustomName(first?.name ?? '');
      setStartStr(formatTime(startTs));
      setEndStr(formatTime(endTs));
      setNotes('');
    }
  }, [open, mode, block, startTs, endTs, tags]);

  const handleSubmit = () => {
    const tag = tags.find((t) => t.id === selectedTagId);
    const name = (customName || tag?.name || 'Focus').trim();
    const sTs = parseTimeOnDate(startTs, startStr);
    let eTs = parseTimeOnDate(startTs, endStr);
    if (eTs <= sTs) eTs = sTs + 15 * 60_000;
    hapticTap('medium');
    onSave({
      tagName: name,
      tagId: tag?.id ?? null,
      color: tag?.color || '#818cf8',
      startTs: sTs,
      endTs: eTs,
      notes: notes.trim(),
    });
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
      />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 34 }}
        className="relative z-10 w-full max-w-md rounded-t-[28px] bg-[#13131b] border-t border-white/[0.1] p-5 safe-bottom shadow-2xl"
      >
            <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-zinc-100">
                  {mode === 'edit' ? 'Редактировать тег-блок' : 'Новый тег-блок'}
                </h3>
                <p className="text-[11px] text-zinc-500">{formatDateStr(new Date(startTs))}</p>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tag Chips */}
            <div className="flex flex-wrap gap-1.5 mb-4 max-h-28 overflow-y-auto no-scrollbar">
              {tags.map((t) => {
                const active = selectedTagId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      hapticTap('light');
                      setSelectedTagId(t.id);
                      setCustomName(t.name);
                    }}
                    style={{
                      backgroundColor: active ? hexToRgba(t.color, 0.28) : 'rgba(255,255,255,0.05)',
                      borderColor: active ? t.color : 'rgba(255,255,255,0.08)',
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium text-zinc-100 transition-all"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                    {t.name}
                  </button>
                );
              })}
            </div>

            {/* Time Range */}
            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                Начало
                <input
                  type="time"
                  value={startStr}
                  onChange={(e) => setStartStr(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                Конец
                <input
                  type="time"
                  value={endStr}
                  onChange={(e) => setEndStr(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[11px] text-zinc-400 mb-4">
              Заметка (опционально)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Что делал в это время..."
                className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400"
              />
            </label>

            <div className="flex items-center gap-2">
              {mode === 'edit' && onDelete && (
                <button
                  onClick={() => {
                    hapticTap('medium');
                    onDelete();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={handleSubmit}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-xs font-bold shadow-md shadow-indigo-500/25 active:scale-[0.98] transition-transform"
              >
                Сохранить блок
              </button>
            </div>
      </motion.div>
    </div>
  );
};
