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

export const BRAND_COLOR_RULES: Array<{ match: RegExp; color: string }> = [
  { match: /youtube|youtu\.be/i, color: '#ef4444' }, // Red
  { match: /telegram|t\.me/i, color: '#38bdf8' },    // Telegram Blue
  { match: /instagram/i, color: '#ec4899' },         // Instagram Pink
  { match: /whatsapp/i, color: '#22c55e' },          // WhatsApp Green
  { match: /spotify/i, color: '#1db954' },           // Spotify Green
  { match: /discord/i, color: '#6366f1' },           // Discord Indigo/Blurple
  { match: /tiktok/i, color: '#f43f5e' },            // TikTok Rose
  { match: /netflix/i, color: '#dc2626' },           // Netflix Red
  { match: /twitch/i, color: '#a855f7' },            // Twitch Purple
  { match: /reddit/i, color: '#f97316' },            // Reddit Orange
  { match: /maps|карты|2gis|2гис|waze|navigator|навигатор/i, color: '#22c55e' }, // Google Maps Green
  { match: /vkontakte|\bvk\b|com\.vkontakte/i, color: '#3b82f6' },
  { match: /chrome|chromium/i, color: '#f59e0b' },   // Chrome Amber
  { match: /firefox/i, color: '#fb923c' },           // Firefox Orange
  { match: /vs code|vscode|code\.exe/i, color: '#3b82f6' },
  { match: /figma/i, color: '#c084fc' },
  { match: /github/i, color: '#94a3b8' },
  { match: /steam/i, color: '#60a5fa' },
  { match: /gmail|mail/i, color: '#f87171' },
  { match: /google play|vending/i, color: '#10b981' },
  { match: /chatgpt|openai/i, color: '#10b981' },
  { match: /t3 code|chronolens/i, color: '#818cf8' },
  { match: /unreal/i, color: '#60a5fa' },
  { match: /google drive|диск/i, color: '#38bdf8' },
  { match: /calendar|календар/i, color: '#60a5fa' },
  { match: /keep|notes|заметк/i, color: '#fbbf24' },
  { match: /translate|перевод/i, color: '#60a5fa' },
  { match: /threads/i, color: '#a1a1aa' },
  { match: /twitter|\bx\b/i, color: '#94a3b8' },
  { match: /телефон|phone|dialer|звонк/i, color: '#22c55e' },
  { match: /камера|camera/i, color: '#38bdf8' },
  { match: /галерея|gallery|photos|фото/i, color: '#fbbf24' },
  { match: /часы|clock/i, color: '#60a5fa' },
  { match: /настройк|settings/i, color: '#94a3b8' },
];

export function resolveAppBrandColor(
  name: string,
  processName?: string | null,
  storedColor?: string | null
): string {
  const hay = `${name} ${processName || ''}`;
  for (const rule of BRAND_COLOR_RULES) {
    if (rule.match.test(hay)) return rule.color;
  }
  return storedColor || hashColor(name);
}

const LEISURE_PATTERNS =
  /youtube|tiktok|instagram|threads|telegram|whatsapp|discord|twitch|reddit|netflix|vk|vkontakte|twitter|facebook|snapchat|pinterest|spotify|music|game|steam|entertainment|resting|отдых|развлеч|соцсет|игр|музык/i;

const PRODUCTIVE_TAG_PATTERNS =
  /coding|vibe|job|work|university|study|unreal|design|research|english|optimizing|focus|deep|учеб|работ|код|проект|дизайн/i;

export function classifyActivityFocus(
  name: string,
  processName: string | null | undefined,
  track: string
): 'focus' | 'leisure' | 'neutral' {
  const hay = `${name} ${processName || ''}`;
  if (track === 'tag' && PRODUCTIVE_TAG_PATTERNS.test(hay)) return 'focus';
  if (LEISURE_PATTERNS.test(hay)) return 'leisure';
  if (track === 'tag') return 'focus';
  // For untagged apps: coding/docs/productivity tools count as focus; everything else neutral
  if (/code|studio|figma|notion|obsidian|docs|terminal|cursor|t3 code|unreal|blender|unity|anki|duolingo|kindle|book|pdf|word|excel/i.test(hay)) {
    return 'focus';
  }
  return 'neutral';
}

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
