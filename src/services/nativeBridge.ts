import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  ActivityInterval,
  DeviceArchiveBundle,
  DeviceDayBundle,
  DeviceInfo,
  DevicePlatform,
  MobileSettings,
  TagDefinition,
  TagRule,
  TagsRulesBundle,
  TimelineTrack,
  UsagePermissionStatus,
} from '../types/chronolens';
import { DEFAULT_TAG_PRESETS, formatDateStr, hashColor, shiftDateStr } from '../lib/format';
import { mergeArchiveBundleInMemory, mergeDayBundleInMemory } from './syncProtocol';
import { mergeImportedCorrections } from './aiService';

// ---- Native Capacitor Plugin Contracts ----

interface ChronoUsageNative {
  getPermissionStatus(): Promise<UsagePermissionStatus>;
  openUsageAccessSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  harvestUsageEvents(opts: {
    sinceTs: number;
    deviceId: string;
    ignoreSystemUi: boolean;
    minIntervalSec: number;
  }): Promise<{ intervals: Array<Omit<ActivityInterval, 'id'>>; lastEventTs: number }>;
  scheduleBackgroundSync(opts: { intervalMinutes: number }): Promise<{ scheduled: boolean }>;
  softHaptic(opts: { style: 'light' | 'medium' }): Promise<void>;
}

interface ChronoDbNative {
  loadMeta(): Promise<{
    tags: TagDefinition[];
    rules: TagRule[];
    devices: DeviceInfo[];
    totalActivities: number;
  }>;
  loadActivitiesChunk(opts: { offset: number; limit: number }): Promise<{
    dict: string[];
    rows: Array<
      [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        string | null,
        number | null,
        number | null,
        number | null,
        number,
        number | null,
        number
      ]
    >;
    hasMore: boolean;
  }>;
  loadAllData(): Promise<{
    activities: ActivityInterval[];
    tags: TagDefinition[];
    rules: TagRule[];
    devices: DeviceInfo[];
  }>;
  upsertActivities(opts: { intervals: Array<Omit<ActivityInterval, 'id'>> }): Promise<{ inserted: number }>;
  importDeviceDayBundle(opts: { bundleJson: string }): Promise<{ imported: number }>;
  importDeviceArchiveBundle(opts: { bundleJson: string }): Promise<{ imported: number }>;
  createTagBlock(opts: { block: Omit<ActivityInterval, 'id'> }): Promise<{ id: number }>;
  updateTagBlock(opts: { block: ActivityInterval }): Promise<void>;
  deleteActivity(opts: { id: number }): Promise<void>;
  confirmAllAiTags(opts: { dayStartTs: number; dayEndTs: number }): Promise<void>;
  discardAllAiTags(opts: { dayStartTs: number; dayEndTs: number }): Promise<void>;
  saveTag(opts: { tag: Partial<TagDefinition> & { name: string; color: string } }): Promise<{ id: number }>;
  deleteTag(opts: { id: number }): Promise<void>;
  saveRule(opts: { rule: Partial<TagRule> & { name: string; tagId: number } }): Promise<{ id: number }>;
  deleteRule(opts: { id: number }): Promise<void>;
  importTagsRules(opts: { bundleJson: string }): Promise<void>;
  upsertDevice(opts: { device: DeviceInfo }): Promise<void>;
}

interface ChronoNetNative {
  request(opts: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; body: string }>;
  startLoopbackOAuth(opts: {
    authUrl: string;
    port: number;
    callbackPath: string;
  }): Promise<{ ok: boolean; code?: string; state?: string; error?: string }>;
}

interface ChronoGoogleAuthNative {
  isAvailable(): Promise<{ available: boolean; statusCode: number }>;
  authorizeDrive(opts: { interactive: boolean }): Promise<{
    ok: boolean;
    accessToken?: string;
    cancelled?: boolean;
    unavailable?: boolean;
    needsInteractive?: boolean;
    error?: string;
  }>;
  clearCachedToken(opts: { accessToken: string }): Promise<void>;
}

const ChronoUsage = registerPlugin<ChronoUsageNative>('ChronoUsage');
const ChronoDb = registerPlugin<ChronoDbNative>('ChronoDb');
const ChronoNet = registerPlugin<ChronoNetNative>('ChronoNet');
const ChronoGoogleAuth = registerPlugin<ChronoGoogleAuthNative>('ChronoGoogleAuth');

export const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

let hapticsEnabledCache = true;

export function setHapticsEnabledCache(enabled: boolean): void {
  hapticsEnabledCache = enabled;
}

export async function hapticTap(style: 'light' | 'medium' = 'light'): Promise<void> {
  if (!isNativeAndroid() || !hapticsEnabledCache) return;
  try {
    await ChronoUsage.softHaptic({ style });
  } catch {
    // ignore
  }
}

export async function nativeHttp(opts: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; body: string }> {
  if (isNativeAndroid()) {
    return ChronoNet.request(opts);
  }
  const res = await fetch(opts.url, {
    method: opts.method,
    headers: opts.headers,
    body: opts.body,
  });
  return { status: res.status, body: await res.text() };
}

export async function startLoopbackOAuth(opts: {
  authUrl: string;
  port: number;
  callbackPath: string;
}): Promise<{ ok: boolean; code?: string; state?: string; error?: string }> {
  if (isNativeAndroid()) {
    return ChronoNet.startLoopbackOAuth(opts);
  }
  return {
    ok: false,
    error: 'OAuth через системный браузер доступен на реальном Android-устройстве.',
  };
}

export async function isNativeGoogleAuthAvailable(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await ChronoGoogleAuth.isAvailable();
    return Boolean(res.available);
  } catch {
    return false;
  }
}

export async function nativeGoogleDriveAuthorize(interactive: boolean): Promise<{
  ok: boolean;
  accessToken?: string;
  cancelled?: boolean;
  unavailable?: boolean;
  needsInteractive?: boolean;
  error?: string;
}> {
  if (!isNativeAndroid()) {
    return { ok: false, unavailable: true, error: 'Доступно на Android.' };
  }
  return ChronoGoogleAuth.authorizeDrive({ interactive });
}

export async function nativeGoogleDriveClearToken(accessToken: string): Promise<void> {
  if (!isNativeAndroid() || !accessToken) return;
  try {
    await ChronoGoogleAuth.clearCachedToken({ accessToken });
  } catch {
    // ignore
  }
}

// ---- Settings persistence ----

const SETTINGS_KEY = 'chronolens_mobile_settings_v1';
const WEB_STATE_KEY = 'chronolens_web_demo_db_v1';

function generateDeviceId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `android-${rand}`;
}

export function loadSettings(): MobileSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MobileSettings>;
      const hapticsOn = parsed.hapticsEnabled ?? true;
      hapticsEnabledCache = hapticsOn;
      return {
        deviceId: parsed.deviceId || generateDeviceId(),
        deviceName: parsed.deviceName || 'Android Phone',
        aiMode: parsed.aiMode || 'api-key',
        aiApiKey: parsed.aiApiKey || '',
        aiApiBaseUrl: parsed.aiApiBaseUrl || 'https://api.openai.com/v1',
        aiModel: parsed.aiModel || 'gpt-5.4-mini',
        recapLanguage: parsed.recapLanguage || 'Russian',
        aiAllowNewTags: parsed.aiAllowNewTags ?? true,
        chatGptConnected: parsed.chatGptConnected ?? false,
        chatGptEmail: parsed.chatGptEmail ?? null,
        ignoreSystemUi: parsed.ignoreSystemUi ?? true,
        hapticsEnabled: hapticsOn,
        minIntervalSec: parsed.minIntervalSec ?? 5,
        googleDrive: {
          connected: parsed.googleDrive?.connected ?? false,
          email: parsed.googleDrive?.email ?? null,
          clientId: parsed.googleDrive?.clientId ?? '',
          clientSecret: parsed.googleDrive?.clientSecret ?? '',
          folderId: parsed.googleDrive?.folderId ?? null,
          lastSyncAt: parsed.googleDrive?.lastSyncAt ?? null,
          wifiOnly: parsed.googleDrive?.wifiOnly ?? true,
          autoSyncEnabled: parsed.googleDrive?.autoSyncEnabled ?? true,
          lastError: parsed.googleDrive?.lastError ?? null,
        },
      };
    }
  } catch {
    // ignore
  }
  const fresh: MobileSettings = {
    deviceId: generateDeviceId(),
    deviceName: 'Android Phone',
    aiMode: 'api-key',
    aiApiKey: '',
    aiApiBaseUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-5.4-mini',
    recapLanguage: 'Russian',
    aiAllowNewTags: true,
    chatGptConnected: false,
    chatGptEmail: null,
    ignoreSystemUi: true,
    hapticsEnabled: true,
    minIntervalSec: 5,
    googleDrive: {
      connected: false,
      email: null,
      clientId: '',
      clientSecret: '',
      folderId: null,
      lastSyncAt: null,
      wifiOnly: true,
      autoSyncEnabled: true,
      lastError: null,
    },
  };
  saveSettings(fresh);
  return fresh;
}

export function saveSettings(s: MobileSettings): void {
  hapticsEnabledCache = s.hapticsEnabled;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ---- Web fallback synthetic store (for browser preview & emulator demo mode) ----

interface WebStoreState {
  activities: ActivityInterval[];
  tags: TagDefinition[];
  rules: TagRule[];
  devices: DeviceInfo[];
}

export function createSyntheticDemoData(androidDeviceId: string): WebStoreState {
  const nowIso = new Date().toISOString();
  const tags: TagDefinition[] = DEFAULT_TAG_PRESETS.map((p, idx) => ({
    id: idx + 1,
    name: p.name,
    color: p.color,
    parentId: null,
    isArchived: false,
    createdAt: nowIso,
  }));

  const rules: TagRule[] = [
    { id: 1, name: 'VS Code → Vibe Coding', tagId: 1, tagName: 'Vibe Coding', tagColor: '#818cf8', matchApp: 'VS Code', matchTitle: null, matchUrl: null, priority: 20, enabled: true },
    { id: 2, name: 'Telegram → Communication', tagId: 5, tagName: 'Communication', tagColor: '#34d399', matchApp: 'Telegram', matchTitle: null, matchUrl: null, priority: 15, enabled: true },
    { id: 3, name: 'YouTube → Entertainment', tagId: 7, tagName: 'Entertainment', tagColor: '#fb7185', matchApp: 'YouTube', matchTitle: null, matchUrl: null, priority: 10, enabled: true },
  ];

  const devices: DeviceInfo[] = [
    { id: androidDeviceId, name: 'Android Phone', platform: 'android', lastSyncAt: nowIso },
    { id: 'pc-local', name: 'Windows PC', platform: 'windows', lastSyncAt: nowIso },
  ];

  const activities: ActivityInterval[] = [];
  let id = 1;
  const today = formatDateStr(new Date());

  const add = (
    deviceId: string,
    platform: 'windows' | 'android',
    track: 'usage' | 'app' | 'tag',
    dateStr: string,
    startH: number,
    startM: number,
    durMin: number,
    name: string,
    detail: string | null,
    color: string,
    tagId: number | null = null,
    source: ActivityInterval['source'] = 'tracker'
  ) => {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const startTs = new Date(y, mo - 1, d, startH, startM, 0, 0).getTime();
    const endTs = startTs + durMin * 60_000;
    activities.push({
      id: id++,
      deviceId,
      devicePlatform: platform,
      track,
      startTs,
      endTs,
      name,
      detail,
      processName: name.toLowerCase().replace(/\s+/g, '.'),
      color,
      tagId,
      source,
      aiConfidence: source === 'ai' ? 0.91 : null,
      isAiUnreviewed: false,
    });
  };

  // Generate 14 days of realistic combined PC + Android history
  for (let offset = 13; offset >= 0; offset--) {
    const dStr = shiftDateStr(today, -offset);
    const vary = (offset * 7) % 25;

    // Morning PC Coding
    add('pc-local', 'windows', 'usage', dStr, 9, 30, 140 + vary, 'Active', null, '#34d399');
    add('pc-local', 'windows', 'app', dStr, 9, 30, 95 + vary, 'VS Code', 'ChronoLens · TypeScript', '#818cf8');
    add('pc-local', 'windows', 'app', dStr, 11, 5 + vary, 45, 'Chrome', 'GitHub · Docs', '#38bdf8');
    add('pc-local', 'windows', 'tag', dStr, 9, 30, 140 + vary, 'Vibe Coding', 'Разработка ChronoLens', '#818cf8', 1, 'ai');

    // Midday Android (during PC Away)
    add(androidDeviceId, 'android', 'usage', dStr, 12, 15, 52, 'Active', null, '#34d399');
    add(androidDeviceId, 'android', 'app', dStr, 12, 15, 28, 'Telegram', 'Чаты и новости', '#34d399');
    add(androidDeviceId, 'android', 'app', dStr, 12, 43, 24, 'YouTube', 'Tech обзор', '#fb7185');
    add(androidDeviceId, 'android', 'tag', dStr, 12, 15, 28, 'Communication', 'Обед · Telegram', '#34d399', 5, 'ai');
    add(androidDeviceId, 'android', 'tag', dStr, 12, 43, 24, 'Entertainment', 'YouTube на обеде', '#fb7185', 7, 'ai');

    // Afternoon PC Job / UE5
    add('pc-local', 'windows', 'usage', dStr, 14, 0, 165, 'Active', null, '#34d399');
    add('pc-local', 'windows', 'app', dStr, 14, 0, 95, 'Unreal Engine', 'Level Blueprint', '#60a5fa');
    add('pc-local', 'windows', 'app', dStr, 15, 35, 70, 'Figma', 'Mobile UI Design', '#c084fc');
    add('pc-local', 'windows', 'tag', dStr, 14, 0, 95, 'Unreal Engine 5', 'Работа над проектом', '#60a5fa', 4, 'ai');
    add('pc-local', 'windows', 'tag', dStr, 15, 35, 70, 'Job', 'Дизайн и задачи', '#38bdf8', 2, 'ai');

    // Evening Android
    add(androidDeviceId, 'android', 'usage', dStr, 19, 30, 70 + (vary % 20), 'Active', null, '#34d399');
    add(androidDeviceId, 'android', 'usage', dStr, 21, 5, 22, 'Active', null, '#34d399');
    add(androidDeviceId, 'android', 'app', dStr, 19, 30, 30, 'Telegram', 'Вечерние чаты', '#34d399');
    add(androidDeviceId, 'android', 'app', dStr, 20, 0, 40 + (vary % 20), 'YouTube', 'Вечерние видео', '#fb7185');
    add(androidDeviceId, 'android', 'app', dStr, 21, 5, 22, 'Spotify', 'Музыка', '#f472b6');
    add(androidDeviceId, 'android', 'tag', dStr, 19, 30, 30, 'Communication', 'Общение вечером', '#34d399', 5, 'ai');
    add(androidDeviceId, 'android', 'tag', dStr, 20, 0, 40 + (vary % 20), 'Entertainment', 'YouTube вечером', '#fb7185', 7, 'ai');
    add(androidDeviceId, 'android', 'tag', dStr, 21, 5, 22, 'Music', 'Spotify', '#f472b6', 10, 'ai');
  }

  return { activities, tags, rules, devices };
}

function loadWebStore(deviceId: string): WebStoreState {
  try {
    const raw = localStorage.getItem(WEB_STATE_KEY);
    if (raw) return JSON.parse(raw) as WebStoreState;
  } catch {
    // ignore
  }
  const demo = createSyntheticDemoData(deviceId);
  localStorage.setItem(WEB_STATE_KEY, JSON.stringify(demo));
  return demo;
}

function saveWebStore(store: WebStoreState): void {
  localStorage.setItem(WEB_STATE_KEY, JSON.stringify(store));
}

// ---- Unified Data & Tracker API ----

export const chronoBridge = {
  async getPermissionStatus(): Promise<UsagePermissionStatus> {
    if (isNativeAndroid()) {
      return ChronoUsage.getPermissionStatus();
    }
    return {
      granted: true,
      batteryOptimizationIgnored: true,
      platform: 'web',
      deviceModel: 'Web Preview',
      sdkInt: 34,
    };
  },

  async openUsageAccessSettings(): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoUsage.openUsageAccessSettings();
    }
  },

  async openBatteryOptimizationSettings(): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoUsage.openBatteryOptimizationSettings();
    }
  },

  async scheduleBackgroundSync(intervalMinutes = 15): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoUsage.scheduleBackgroundSync({ intervalMinutes });
    }
  },

  async harvestAndroidUsage(settings: MobileSettings): Promise<number> {
    if (!isNativeAndroid()) return 0;
    const lastKey = 'chronolens_last_harvest_ts';
    const rawLast = Number(localStorage.getItem(lastKey) || '0');
    // On very first grant, backfill last 7 days of Android UsageEvents!
    const sinceTs =
      rawLast > 0 ? Math.max(rawLast - 60_000, Date.now() - 7 * 86_400_000) : Date.now() - 7 * 86_400_000;

    const res = await ChronoUsage.harvestUsageEvents({
      sinceTs,
      deviceId: settings.deviceId,
      ignoreSystemUi: settings.ignoreSystemUi,
      minIntervalSec: settings.minIntervalSec,
    });

    if (res.intervals.length > 0) {
      await ChronoDb.upsertActivities({ intervals: res.intervals });
    }
    if (res.lastEventTs > 0) {
      localStorage.setItem(lastKey, String(res.lastEventTs));
    }
    return res.intervals.length;
  },

  async loadAll(deviceId: string): Promise<WebStoreState> {
    if (isNativeAndroid()) {
      let meta = await ChronoDb.loadMeta();
      if (meta.tags.length === 0) {
        for (const p of DEFAULT_TAG_PRESETS) {
          await ChronoDb.saveTag({ tag: { name: p.name, color: p.color } });
        }
        meta = await ChronoDb.loadMeta();
      }
      const activities: ActivityInterval[] = [];
      const PAGE_SIZE = 8000;
      let offset = 0;
      while (true) {
        const chunk = await ChronoDb.loadActivitiesChunk({ offset, limit: PAGE_SIZE });
        const dict = chunk.dict || [];
        for (const row of chunk.rows || []) {
          activities.push({
            id: row[0],
            deviceId: dict[row[1]] || 'pc-local',
            devicePlatform: (dict[row[2]] || 'windows') as DevicePlatform,
            track: (dict[row[3]] || 'app') as TimelineTrack,
            startTs: row[4],
            endTs: row[5],
            name: dict[row[6]] || 'Unknown',
            detail: row[7],
            processName: row[8] !== null ? dict[row[8]] ?? null : null,
            color: row[9] !== null ? dict[row[9]] ?? null : null,
            tagId: row[10],
            source: (dict[row[11]] || 'tracker') as ActivityInterval['source'],
            aiConfidence: row[12],
            isAiUnreviewed: Boolean(row[13]),
          });
        }
        if (!chunk.hasMore || (chunk.rows?.length ?? 0) < PAGE_SIZE) break;
        offset += chunk.rows.length;
      }
      return {
        activities,
        tags: meta.tags,
        rules: meta.rules,
        devices: meta.devices,
      };
    }
    return loadWebStore(deviceId);
  },

  async createTagBlock(deviceId: string, block: Omit<ActivityInterval, 'id'>): Promise<number> {
    if (isNativeAndroid()) {
      const r = await ChronoDb.createTagBlock({ block });
      return r.id;
    }
    const store = loadWebStore(deviceId);
    const id = store.activities.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    store.activities.push({ ...block, id });
    saveWebStore(store);
    return id;
  },

  async updateTagBlock(deviceId: string, block: ActivityInterval): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.updateTagBlock({ block });
      return;
    }
    const store = loadWebStore(deviceId);
    store.activities = store.activities.map((a) => (a.id === block.id ? block : a));
    saveWebStore(store);
  },

  async deleteActivity(deviceId: string, id: number): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.deleteActivity({ id });
      return;
    }
    const store = loadWebStore(deviceId);
    store.activities = store.activities.filter((a) => a.id !== id);
    saveWebStore(store);
  },

  async confirmAllAiTags(deviceId: string, dayStartTs: number, dayEndTs: number): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.confirmAllAiTags({ dayStartTs, dayEndTs });
      return;
    }
    const store = loadWebStore(deviceId);
    store.activities = store.activities.map((a) =>
      a.track === 'tag' && a.endTs > dayStartTs && a.startTs < dayEndTs
        ? { ...a, isAiUnreviewed: false }
        : a
    );
    saveWebStore(store);
  },

  async discardAllAiTags(deviceId: string, dayStartTs: number, dayEndTs: number): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.discardAllAiTags({ dayStartTs, dayEndTs });
      return;
    }
    const store = loadWebStore(deviceId);
    store.activities = store.activities.filter(
      (a) => !(a.track === 'tag' && a.isAiUnreviewed && a.endTs > dayStartTs && a.startTs < dayEndTs)
    );
    saveWebStore(store);
  },

  async saveTag(
    deviceId: string,
    tag: Partial<TagDefinition> & { name: string; color: string }
  ): Promise<number> {
    if (isNativeAndroid()) {
      const r = await ChronoDb.saveTag({ tag });
      return r.id;
    }
    const store = loadWebStore(deviceId);
    if (tag.id) {
      store.tags = store.tags.map((t) =>
        t.id === tag.id ? { ...t, name: tag.name, color: tag.color } : t
      );
      saveWebStore(store);
      return tag.id;
    }
    const existing = store.tags.find((t) => t.name.toLowerCase() === tag.name.toLowerCase());
    if (existing) return existing.id;
    const id = store.tags.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    store.tags.push({
      id,
      name: tag.name,
      color: tag.color || hashColor(tag.name),
      parentId: null,
      isArchived: false,
      createdAt: new Date().toISOString(),
    });
    saveWebStore(store);
    return id;
  },

  async deleteTag(deviceId: string, id: number): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.deleteTag({ id });
      return;
    }
    const store = loadWebStore(deviceId);
    store.tags = store.tags.filter((t) => t.id !== id);
    store.rules = store.rules.filter((r) => r.tagId !== id);
    saveWebStore(store);
  },

  async saveRule(
    deviceId: string,
    rule: Partial<TagRule> & { name: string; tagId: number }
  ): Promise<number> {
    if (isNativeAndroid()) {
      const r = await ChronoDb.saveRule({ rule });
      return r.id;
    }
    const store = loadWebStore(deviceId);
    const tag = store.tags.find((t) => t.id === rule.tagId);
    if (rule.id) {
      store.rules = store.rules.map((r) =>
        r.id === rule.id
          ? {
              ...r,
              ...rule,
              tagName: tag?.name,
              tagColor: tag?.color,
            }
          : r
      );
      saveWebStore(store);
      return rule.id;
    }
    const id = store.rules.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    store.rules.push({
      id,
      name: rule.name,
      tagId: rule.tagId,
      tagName: tag?.name,
      tagColor: tag?.color,
      matchApp: rule.matchApp ?? null,
      matchTitle: rule.matchTitle ?? null,
      matchUrl: rule.matchUrl ?? null,
      priority: rule.priority ?? 10,
      enabled: rule.enabled ?? true,
    });
    saveWebStore(store);
    return id;
  },

  async deleteRule(deviceId: string, id: number): Promise<void> {
    if (isNativeAndroid()) {
      await ChronoDb.deleteRule({ id });
      return;
    }
    const store = loadWebStore(deviceId);
    store.rules = store.rules.filter((r) => r.id !== id);
    saveWebStore(store);
  },

  async importDeviceDayBundle(deviceId: string, bundle: DeviceDayBundle): Promise<number> {
    if (isNativeAndroid()) {
      const r = await ChronoDb.importDeviceDayBundle({ bundleJson: JSON.stringify(bundle) });
      return r.imported;
    }
    const store = loadWebStore(deviceId);
    const res = mergeDayBundleInMemory(store.activities, bundle, store.tags);
    store.activities = res.merged;
    const idx = store.devices.findIndex((d) => d.id === res.device.id);
    if (idx >= 0) store.devices[idx] = res.device;
    else store.devices.push(res.device);
    saveWebStore(store);
    return res.importedCount;
  },

  async importDeviceArchiveBundle(deviceId: string, bundle: DeviceArchiveBundle): Promise<number> {
    if (isNativeAndroid()) {
      const r = await ChronoDb.importDeviceArchiveBundle({ bundleJson: JSON.stringify(bundle) });
      return r.imported;
    }
    const store = loadWebStore(deviceId);
    const res = mergeArchiveBundleInMemory(store.activities, bundle, store.tags);
    store.activities = res.merged;
    const idx = store.devices.findIndex((d) => d.id === res.device.id);
    if (idx >= 0) store.devices[idx] = res.device;
    else store.devices.push(res.device);
    saveWebStore(store);
    return res.importedCount;
  },

  async importTagsRules(deviceId: string, bundle: TagsRulesBundle): Promise<void> {
    mergeImportedCorrections(bundle.corrections);
    if (isNativeAndroid()) {
      await ChronoDb.importTagsRules({ bundleJson: JSON.stringify(bundle) });
      return;
    }
    const store = loadWebStore(deviceId);
    for (const t of bundle.tags) {
      if (!store.tags.some((x) => x.name.toLowerCase() === t.name.toLowerCase())) {
        const id = store.tags.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        store.tags.push({
          id,
          name: t.name,
          color: t.color,
          parentId: null,
          isArchived: t.isArchived,
          createdAt: new Date().toISOString(),
        });
      }
    }
    for (const r of bundle.rules) {
      const tag = store.tags.find((x) => x.name.toLowerCase() === r.tagName.toLowerCase());
      if (!tag) continue;
      if (!store.rules.some((x) => x.name.toLowerCase() === r.name.toLowerCase())) {
        const id = store.rules.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        store.rules.push({
          id,
          name: r.name,
          tagId: tag.id,
          tagName: tag.name,
          tagColor: tag.color,
          matchApp: r.matchApp,
          matchTitle: r.matchTitle,
          matchUrl: r.matchUrl,
          priority: r.priority,
          enabled: r.enabled,
        });
      }
    }
    saveWebStore(store);
  },

  async upsertLocalDevice(settings: MobileSettings): Promise<void> {
    const dev: DeviceInfo = {
      id: settings.deviceId,
      name: settings.deviceName,
      platform: 'android',
      lastSyncAt: new Date().toISOString(),
    };
    if (isNativeAndroid()) {
      await ChronoDb.upsertDevice({ device: dev });
      return;
    }
    const store = loadWebStore(settings.deviceId);
    const idx = store.devices.findIndex((d) => d.id === dev.id);
    if (idx >= 0) store.devices[idx] = dev;
    else store.devices.push(dev);
    saveWebStore(store);
  },

  async loadDemoDataForTesting(deviceId: string): Promise<void> {
    const demo = createSyntheticDemoData(deviceId);
    if (isNativeAndroid()) {
      for (const t of demo.tags) {
        await ChronoDb.saveTag({ tag: { name: t.name, color: t.color } });
      }
      for (const d of demo.devices) {
        await ChronoDb.upsertDevice({ device: d });
      }
      await ChronoDb.upsertActivities({
        intervals: demo.activities.map(({ id: _id, ...rest }) => rest),
      });
      return;
    }
    saveWebStore(demo);
  },
};
