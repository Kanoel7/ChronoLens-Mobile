import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { TagDefinition, TagRule } from '../types/chronolens';
import { SOFT_PALETTE } from '../lib/format';
import { hapticTap } from '../services/nativeBridge';

interface TagsViewProps {
  tags: TagDefinition[];
  rules: TagRule[];
  onSaveTag: (tag: { name: string; color: string }) => void;
  onDeleteTag: (id: number) => void;
  onSaveRule: (rule: { name: string; tagId: number; matchApp: string }) => void;
  onDeleteRule: (id: number) => void;
}

export const TagsView: React.FC<TagsViewProps> = ({
  tags,
  rules,
  onSaveTag,
  onDeleteTag,
  onSaveRule,
  onDeleteRule,
}) => {
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState(SOFT_PALETTE[0]);

  const [ruleApp, setRuleApp] = useState('');
  const [ruleTagId, setRuleTagId] = useState<number>(tags[0]?.id || 1);

  const handleAddTag = () => {
    const clean = tagName.trim();
    if (!clean) return;
    hapticTap('medium');
    onSaveTag({ name: clean, color: tagColor });
    setTagName('');
  };

  const handleAddRule = () => {
    const clean = ruleApp.trim();
    const targetTag = tags.find((t) => t.id === ruleTagId) || tags[0];
    if (!clean || !targetTag) return;
    hapticTap('medium');
    onSaveRule({
      name: `${clean} → ${targetTag.name}`,
      tagId: targetTag.id,
      matchApp: clean,
    });
    setRuleApp('');
  };

  return (
    <div className="flex flex-col gap-3.5 pb-16">
      {/* Create Tag */}
      <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="text-xs font-semibold text-zinc-100">Новый тег</div>
        <div className="flex gap-2">
          <input
            type="text"
            value={tagName}
            onChange={(e) => setTagName(e.target.value)}
            placeholder="Название тега (например, Gym)"
            className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none focus:border-indigo-400"
          />
          <button
            onClick={handleAddTag}
            className="px-3.5 py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {SOFT_PALETTE.map((c) => (
            <button
              key={c}
              onClick={() => setTagColor(c)}
              style={{ backgroundColor: c }}
              className={`w-6 h-6 rounded-full transition-transform ${
                tagColor === c ? 'scale-115 ring-2 ring-white' : 'opacity-70'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Existing Tags */}
      <div className="glass-card rounded-2xl p-3.5">
        <div className="text-xs font-semibold text-zinc-100 mb-2">
          Твои теги ({tags.length})
        </div>
        <div className="flex flex-col divide-y divide-white/[0.05]">
          {tags.map((t) => (
            <div key={t.id} className="py-2 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs text-zinc-100 font-medium">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: t.color }} />
                {t.name}
              </span>
              <button
                onClick={() => {
                  hapticTap('light');
                  onDeleteTag(t.id);
                }}
                className="p-1.5 text-zinc-500 hover:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Auto-Tag Rules */}
      <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="text-xs font-semibold text-zinc-100">Авто-правила по приложению</div>
        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={ruleApp}
            onChange={(e) => setRuleApp(e.target.value)}
            placeholder="Приложение содержит (например, Telegram)"
            className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs text-zinc-100 outline-none"
          />
          <div className="flex gap-2">
            <select
              value={ruleTagId}
              onChange={(e) => setRuleTagId(Number(e.target.value))}
              className="flex-1 px-3 py-2 rounded-xl bg-[#16161f] border border-white/[0.1] text-xs text-zinc-100 outline-none"
            >
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              onClick={handleAddRule}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-semibold"
            >
              Добавить
            </button>
          </div>
        </div>

        <div className="flex flex-col divide-y divide-white/[0.05] mt-1">
          {rules.map((r) => (
            <div key={r.id} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-zinc-100 font-medium truncate">{r.name}</div>
                <div className="text-[10px] text-zinc-500">App: {r.matchApp || '—'}</div>
              </div>
              <button
                onClick={() => onDeleteRule(r.id)}
                className="p-1.5 text-zinc-500 hover:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
