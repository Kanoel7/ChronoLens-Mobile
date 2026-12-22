export const SOFT_PALETTE = [
  '#818cf8', // indigo
  '#38bdf8', // sky
  '#34d399', // emerald
  '#fbbf24', // amber
  '#f472b6', // pink
  '#a78bfa', // violet
  '#2dd4bf', // teal
  '#fb923c', // orange
  '#60a5fa', // blue
  '#c084fc', // purple
];

export const DEFAULT_TAG_PRESETS: Array<{ name: string; color: string }> = [
  { name: 'Vibe Coding', color: '#818cf8' },
  { name: 'Job', color: '#38bdf8' },
  { name: 'University', color: '#a78bfa' },
  { name: 'Unreal Engine 5', color: '#60a5fa' },
  { name: 'Communication', color: '#34d399' },
  { name: 'Optimizing Life', color: '#2dd4bf' },
  { name: 'Entertainment', color: '#fb7185' },
  { name: 'Resting', color: '#fbbf24' },
  { name: 'English', color: '#c084fc' },
  { name: 'Music', color: '#f472b6' },
];

export function hashColor(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return SOFT_PALETTE[Math.abs(h) % SOFT_PALETTE.length];
}

export function hexToRgba(hex: string | null | undefined, alpha: number): string {
  if (!hex) return `rgba(129, 140, 248, ${alpha})`;
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(129, 140, 248, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatDateStr(dt);
}

export function getDayBounds(dateStr: string): { dayStartTs: number; dayEndTs: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dayStartTs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const dayEndTs = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  return { dayStartTs, dayEndTs };
}

export function formatDuration(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0 && m > 0) return `${h}ч ${m}м`;
  if (h > 0) return `${h}ч`;
  if (m > 0) return `${m}м`;
  return sec > 0 ? `${sec}с` : '0м';
}

export function formatDurationShort(hours: number): string {
  if (hours <= 0) return '0ч';
  if (hours < 1) return `${Math.round(hours * 60)}м`;
  return `${hours.toFixed(1)}ч`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatPrettyDate(dateStr: string): string {
  const today = formatDateStr(new Date());
  const yesterday = shiftDateStr(today, -1);
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const formatted = dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  if (dateStr === today) return `Сегодня, ${formatted}`;
  if (dateStr === yesterday) return `Вчера, ${formatted}`;
  const weekday = dt.toLocaleDateString('ru-RU', { weekday: 'short' });
  return `${weekday[0].toUpperCase() + weekday.slice(1)}, ${formatted}`;
}

export function formatRelativeSync(iso: string | null): string {
  if (!iso) return 'Не синхронизировано';
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'только что';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} мин назад`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ч назад`;
  return `${Math.floor(diffSec / 86400)} дн назад`;
}

export function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    const c1y = Math.max(minY, Math.min(maxY, cp1y));
    const c2y = Math.max(minY, Math.min(maxY, cp2y));

    d += ` C ${cp1x.toFixed(2)} ${c1y.toFixed(2)}, ${cp2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}
