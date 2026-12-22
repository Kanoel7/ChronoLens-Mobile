import React from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Clock, LayoutGrid, RefreshCw, Sparkles } from 'lucide-react';
import { MobileTab } from '../types/chronolens';
import { hapticTap } from '../services/nativeBridge';

interface BottomDockProps {
  activeTab: MobileTab;
  onChangeTab: (tab: MobileTab) => void;
}

const ITEMS: Array<{ id: MobileTab; label: string; icon: React.ReactNode }> = [
  { id: 'today', label: 'Сегодня', icon: <LayoutGrid className="w-[18px] h-[18px]" /> },
  { id: 'timeline', label: 'Timeline', icon: <Clock className="w-[18px] h-[18px]" /> },
  { id: 'stats', label: 'Stats', icon: <BarChart3 className="w-[18px] h-[18px]" /> },
  { id: 'insights', label: 'Insights', icon: <Sparkles className="w-[18px] h-[18px]" /> },
  { id: 'sync', label: 'Sync', icon: <RefreshCw className="w-[18px] h-[18px]" /> },
];

export const BottomDock: React.FC<BottomDockProps> = ({ activeTab, onChangeTab }) => {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 px-3 safe-bottom pointer-events-none">
      <nav className="floating-dock pointer-events-auto max-w-md mx-auto rounded-[24px] p-1.5 grid grid-cols-5">
        {ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                hapticTap('light');
                onChangeTab(item.id);
              }}
              className={`relative z-10 flex flex-col items-center justify-center gap-0.5 py-2 rounded-[18px] text-[10px] font-medium transition-colors ${
                active ? 'text-indigo-100' : 'text-zinc-500 active:text-zinc-300'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="dockActivePill"
                  transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                  className="absolute inset-0 rounded-[18px] bg-indigo-500/22 border border-indigo-400/25 -z-10"
                />
              )}
              <span className={active ? 'text-indigo-300' : ''}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
