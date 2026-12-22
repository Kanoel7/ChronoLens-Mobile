import {
  ActivityInterval,
  AiCorrectionRecord,
  DeviceDayBundle,
  DeviceInfo,
  DevicePlatform,
  SyncActivityRecord,
  TagDefinition,
  TagRule,
  TagsRulesBundle,
} from '../types/chronolens';
import { formatDateStr, getDayBounds, hashColor } from '../lib/format';

export const SYNC_BUNDLE_VERSION = 1 as const;
export const DRIVE_FOLDER_NAME = 'ChronoLens';
export const TAGS_RULES_FILENAME = 'tags-rules.json';

export function dayBundleFilename(deviceId: string, date: string): string {
  const safeId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `day-${safeId}-${date}.json`;
}

export function parseDayBundleFilename(
  filename: string
): { deviceId: string; date: string } | null {
  const m = filename.match(/^day-([a-zA-Z0-9_-]+)-(\d{4}-\d{2}-\d{2})\.json$/);
  if (!m) return null;
  return { deviceId: m[1], date: m[2] };
}

export function buildDeviceDayBundle(
  deviceId: string,
  deviceName: string,
  platform: DevicePlatform,
  date: string,
  allActivities: ActivityInterval[],
  tags: TagDefinition[]
): DeviceDayBundle {
  const { dayStartTs, dayEndTs } = getDayBounds(date);
  const tagNameById = new Map(tags.map((t) => [t.id, t.name]));

  const activities: SyncActivityRecord[] = allActivities
    .filter(
      (a) =>
        a.deviceId === deviceId &&
        a.endTs > dayStartTs &&
        a.startTs < dayEndTs
    )
    .sort((a, b) => a.startTs - b.startTs)
    .map((a) => ({
      track: a.track,
      startTs: Math.max(a.startTs, dayStartTs),
      endTs: Math.min(a.endTs, dayEndTs),
      name: a.name,
      detail: a.detail,
      processName: a.processName,
      color: a.color,
      tagName: a.tagId ? tagNameById.get(a.tagId) ?? (a.track === 'tag' ? a.name : null) : a.track === 'tag' ? a.name : null,
      source: a.source,
      aiConfidence: a.aiConfidence,
      isAiUnreviewed: a.isAiUnreviewed,
    }));

  return {
    version: SYNC_BUNDLE_VERSION,
    deviceId,
    deviceName,
    platform,
    date,
    exportedAt: new Date().toISOString(),
    activities,
  };
}

export function buildTagsRulesBundle(
  tags: TagDefinition[],
  rules: TagRule[],
  corrections: AiCorrectionRecord[] = []
): TagsRulesBundle {
  const tagById = new Map(tags.map((t) => [t.id, t.name]));
  return {
    version: SYNC_BUNDLE_VERSION,
    updatedAt: new Date().toISOString(),
    tags: tags.map((t) => ({
      name: t.name,
      color: t.color,
      isArchived: t.isArchived,
    })),
    rules: rules
      .map((r) => ({
        name: r.name,
        tagName: r.tagName || tagById.get(r.tagId) || '',
        matchApp: r.matchApp,
        matchTitle: r.matchTitle,
        matchUrl: r.matchUrl,
        priority: r.priority,
        enabled: r.enabled,
      }))
      .filter((r) => r.tagName.length > 0),
    corrections: corrections.slice(0, 40),
  };
}

/**
 * Pure conflict-free merge of a remote DeviceDayBundle into an activity list.
 * Replaces ONLY intervals belonging to (bundle.deviceId) within bundle.date's bounds.
 */
export function mergeDayBundleInMemory(
  existing: ActivityInterval[],
  bundle: DeviceDayBundle,
  tags: TagDefinition[],
  nextIdStart = 1
): { merged: ActivityInterval[]; importedCount: number; device: DeviceInfo } {
  const { dayStartTs, dayEndTs } = getDayBounds(bundle.date);
  const tagByName = new Map(tags.map((t) => [t.name.toLowerCase(), t]));

  const kept = existing.filter((a) => {
    if (a.deviceId !== bundle.deviceId) return true;
    // Remove intervals inside this day for this device so re-sync is 100% idempotent
    return a.endTs <= dayStartTs || a.startTs >= dayEndTs;
  });

  let nextId = Math.max(
    nextIdStart,
    existing.reduce((m, a) => Math.max(m, a.id), 0) + 1
  );

  const incoming: ActivityInterval[] = bundle.activities
    .filter((r) => r.endTs > r.startTs)
    .map((r) => {
      const matchedTag = r.tagName ? tagByName.get(r.tagName.toLowerCase()) : undefined;
      return {
        id: nextId++,
        deviceId: bundle.deviceId,
        devicePlatform: bundle.platform,
        track: r.track,
        startTs: r.startTs,
        endTs: r.endTs,
        name: r.name,
        detail: r.detail,
        processName: r.processName,
        color: r.color || matchedTag?.color || hashColor(r.name),
        tagId: matchedTag?.id ?? null,
        source: r.source,
        aiConfidence: r.aiConfidence,
        isAiUnreviewed: r.isAiUnreviewed,
      };
    });

  return {
    merged: [...kept, ...incoming].sort((a, b) => a.startTs - b.startTs),
    importedCount: incoming.length,
    device: {
      id: bundle.deviceId,
      name: bundle.deviceName,
      platform: bundle.platform,
      lastSyncAt: bundle.exportedAt || new Date().toISOString(),
    },
  };
}

export function getActiveDatesForDevice(
  activities: ActivityInterval[],
  deviceId: string,
  maxDays = 30
): string[] {
  const set = new Set<string>();
  for (const a of activities) {
    if (a.deviceId !== deviceId) continue;
    set.add(formatDateStr(new Date(a.startTs)));
  }
  return Array.from(set).sort().slice(-maxDays);
}

export interface LanPairPayload {
  type: 'chronolens-lan-v1';
  hostUrl: string;
  pairToken: string;
  pcName: string;
  googleClientId?: string;
}

export function parsePairingInput(raw: string): LanPairPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<LanPairPayload>;
    if (parsed.hostUrl && parsed.pairToken) {
      return {
        type: 'chronolens-lan-v1',
        hostUrl: parsed.hostUrl.replace(/\/+$/, ''),
        pairToken: parsed.pairToken,
        pcName: parsed.pcName || 'Windows PC',
        googleClientId: parsed.googleClientId,
      };
    }
  } catch {
    // Also support compact URI: chronolens://pair?url=...&token=...&name=...
    if (trimmed.startsWith('chronolens://pair')) {
      try {
        const u = new URL(trimmed.replace('chronolens://', 'https://'));
        const hostUrl = u.searchParams.get('url');
        const pairToken = u.searchParams.get('token');
        if (hostUrl && pairToken) {
          return {
            type: 'chronolens-lan-v1',
            hostUrl: hostUrl.replace(/\/+$/, ''),
            pairToken,
            pcName: u.searchParams.get('name') || 'Windows PC',
            googleClientId: u.searchParams.get('gclient') || undefined,
          };
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}
