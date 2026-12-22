import {
  ActivityInterval,
  AiCorrectionRecord,
  CompactArchiveRow,
  DeviceArchiveBundle,
  DeviceDayBundle,
  DeviceInfo,
  DevicePlatform,
  SyncActivityRecord,
  TagDefinition,
  TagRule,
  TagsRulesBundle,
  TimelineTrack,
} from '../types/chronolens';
import { formatDateStr, getDayBounds, hashColor, shiftDateStr } from '../lib/format';

export const SYNC_BUNDLE_VERSION = 1 as const;
export const RECENT_DAY_WINDOW = 30;
export const DRIVE_FOLDER_NAME = 'ChronoLens';
export const TAGS_RULES_FILENAME = 'tags-rules.json';

const ARCHIVE_TRACK_TO_CODE: Record<TimelineTrack, number> = {
  usage: 0,
  app: 1,
  tag: 2,
  document: 3,
};
const ARCHIVE_CODE_TO_TRACK: TimelineTrack[] = ['usage', 'app', 'tag', 'document'];
const ARCHIVE_SOURCE_TO_CODE: Record<SyncActivityRecord['source'], number> = {
  tracker: 0,
  manictime: 1,
  manual: 2,
  ai: 3,
  rule: 4,
};
const ARCHIVE_CODE_TO_SOURCE: SyncActivityRecord['source'][] = [
  'tracker',
  'manictime',
  'manual',
  'ai',
  'rule',
];

function safeId(deviceId: string): string {
  return deviceId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function dayBundleFilename(deviceId: string, date: string): string {
  return `day-${safeId(deviceId)}-${date}.json`;
}

export function archiveBundleFilename(deviceId: string, year: string): string {
  return `archive-${safeId(deviceId)}-${year}.json`;
}

export function manifestFilename(deviceId: string): string {
  return `manifest-${safeId(deviceId)}.json`;
}

export function parseDayBundleFilename(
  filename: string
): { deviceId: string; date: string } | null {
  const m = filename.match(/^day-([a-zA-Z0-9_-]+)-(\d{4}-\d{2}-\d{2})\.json$/);
  if (!m) return null;
  return { deviceId: m[1], date: m[2] };
}

export function parseArchiveBundleFilename(
  filename: string
): { deviceId: string; year: string } | null {
  const m = filename.match(/^archive-([a-zA-Z0-9_-]+)-(\d{4})\.json$/);
  if (!m) return null;
  return { deviceId: m[1], year: m[2] };
}

export function parseManifestFilename(filename: string): { deviceId: string } | null {
  const m = filename.match(/^manifest-([a-zA-Z0-9_-]+)\.json$/);
  if (!m) return null;
  return { deviceId: m[1] };
}

/** Fast deterministic fingerprint for change detection (no crypto dependency needed). */
export function computePayloadFingerprint(payload: unknown): string {
  const str = JSON.stringify(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}:${str.length}`;
}

export function getRecentCutoffDate(windowDays = RECENT_DAY_WINDOW): string {
  const today = formatDateStr(new Date());
  return shiftDateStr(today, -(windowDays - 1));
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
        a.track !== 'document' &&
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
      tagName: a.tagId
        ? tagNameById.get(a.tagId) ?? (a.track === 'tag' ? a.name : null)
        : a.track === 'tag'
          ? a.name
          : null,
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

/**
 * Builds compact yearly archive bundles for all local device history strictly older than `cutoffDate`.
 */
export function buildDeviceYearlyArchives(
  deviceId: string,
  deviceName: string,
  platform: DevicePlatform,
  cutoffDate: string,
  allActivities: ActivityInterval[],
  tags: TagDefinition[]
): DeviceArchiveBundle[] {
  const { dayStartTs: cutoffTs } = getDayBounds(cutoffDate);
  const tagNameById = new Map(tags.map((t) => [t.id, t.name]));
  const older = allActivities.filter(
    (a) => a.deviceId === deviceId && a.track !== 'document' && a.startTs < cutoffTs
  );
  if (older.length === 0) return [];

  const byYear = new Map<string, ActivityInterval[]>();
  for (const a of older) {
    const yr = formatDateStr(new Date(a.startTs)).slice(0, 4);
    let list = byYear.get(yr);
    if (!list) {
      list = [];
      byYear.set(yr, list);
    }
    list.push(a);
  }

  const cutoffYear = cutoffDate.slice(0, 4);
  const cutoffPrevDay = shiftDateStr(cutoffDate, -1);
  const archives: DeviceArchiveBundle[] = [];

  for (const yr of Array.from(byYear.keys()).sort((a, b) => b.localeCompare(a))) {
    const fromDate = `${yr}-01-01`;
    const toDate = yr === cutoffYear ? cutoffPrevDay : `${yr}-12-31`;
    if (toDate < fromDate) continue;
    const { dayStartTs: fromTs } = getDayBounds(fromDate);
    const { dayEndTs: rawToTs } = getDayBounds(toDate);
    const toTs = Math.min(rawToTs, cutoffTs);
    if (toTs <= fromTs) continue;

    const rows: CompactArchiveRow[] = [];
    for (const a of byYear.get(yr)!) {
      const s = Math.max(a.startTs, fromTs);
      const e = Math.min(a.endTs, toTs);
      if (e <= s) continue;
      const tagName = a.tagId
        ? tagNameById.get(a.tagId) ?? (a.track === 'tag' ? a.name : null)
        : a.track === 'tag'
          ? a.name
          : null;
      rows.push([
        ARCHIVE_TRACK_TO_CODE[a.track] ?? 1,
        s,
        e,
        a.name,
        a.color,
        tagName,
        ARCHIVE_SOURCE_TO_CODE[a.source] ?? 0,
      ]);
    }

    if (rows.length > 0) {
      rows.sort((a, b) => a[1] - b[1]);
      archives.push({
        version: 2,
        kind: 'archive',
        deviceId,
        deviceName,
        platform,
        year: yr,
        fromDate,
        toDate,
        fromTs,
        toTs,
        exportedAt: new Date().toISOString(),
        rows,
      });
    }
  }

  return archives;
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

/**
 * Pure conflict-free merge of a remote DeviceArchiveBundle (yearly history) into an activity list.
 * Replaces ONLY intervals belonging to (bundle.deviceId) inside [bundle.fromTs, bundle.toTs).
 */
export function mergeArchiveBundleInMemory(
  existing: ActivityInterval[],
  bundle: DeviceArchiveBundle,
  tags: TagDefinition[],
  nextIdStart = 1
): { merged: ActivityInterval[]; importedCount: number; device: DeviceInfo } {
  const tagByName = new Map(tags.map((t) => [t.name.toLowerCase(), t]));

  const kept = existing.filter((a) => {
    if (a.deviceId !== bundle.deviceId) return true;
    return a.endTs <= bundle.fromTs || a.startTs >= bundle.toTs;
  });

  let nextId = Math.max(
    nextIdStart,
    existing.reduce((m, a) => Math.max(m, a.id), 0) + 1
  );

  const incoming: ActivityInterval[] = [];
  for (const row of bundle.rows ?? []) {
    if (!row || row[2] <= row[1]) continue;
    const track = ARCHIVE_CODE_TO_TRACK[row[0]] ?? 'app';
    const name = String(row[3] || 'Unknown');
    const color = row[4] ?? null;
    const tagName = row[5] ?? null;
    const source = ARCHIVE_CODE_TO_SOURCE[row[6]] ?? 'tracker';
    const matchedTag = tagName ? tagByName.get(tagName.toLowerCase()) : undefined;
    incoming.push({
      id: nextId++,
      deviceId: bundle.deviceId,
      devicePlatform: bundle.platform,
      track,
      startTs: row[1],
      endTs: row[2],
      name,
      detail: null,
      processName: null,
      color: color || matchedTag?.color || hashColor(name),
      tagId: matchedTag?.id ?? null,
      source,
      aiConfidence: null,
      isAiUnreviewed: false,
    });
  }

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

/**
 * Returns active dates for a device inside the recent window, sorted NEWEST FIRST (today first!).
 */
export function getActiveDatesForDevice(
  activities: ActivityInterval[],
  deviceId: string,
  maxDays = RECENT_DAY_WINDOW,
  minDate?: string
): string[] {
  const set = new Set<string>();
  for (const a of activities) {
    if (a.deviceId !== deviceId) continue;
    const dStr = formatDateStr(new Date(a.startTs));
    if (minDate && dStr < minDate) continue;
    set.add(dStr);
  }
  return Array.from(set)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, maxDays);
}
