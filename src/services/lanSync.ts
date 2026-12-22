import {
  ActivityInterval,
  DeviceDayBundle,
  MobileSettings,
  SyncResult,
  TagDefinition,
  TagRule,
  TagsRulesBundle,
} from '../types/chronolens';
import { loadAiCorrections } from './aiService';
import { nativeHttp } from './nativeBridge';
import {
  buildDeviceDayBundle,
  buildTagsRulesBundle,
  getActiveDatesForDevice,
} from './syncProtocol';

export async function testLanConnection(
  hostUrl: string,
  pairToken: string
): Promise<{ ok: boolean; pcName?: string; deviceId?: string; error?: string }> {
  const base = hostUrl.trim().replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'Укажи адрес ПК (например http://192.168.1.42:43821)' };
  try {
    const res = await nativeHttp({
      url: `${base}/api/sync/ping`,
      method: 'GET',
      headers: { Authorization: `Bearer ${pairToken.trim()}` },
    });
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, error: `ПК ответил ${res.status}: проверь токен и Wi-Fi` };
    }
    const json = JSON.parse(res.body) as {
      ok: boolean;
      pcName?: string;
      deviceId?: string;
    };
    return { ok: true, pcName: json.pcName || 'Windows PC', deviceId: json.deviceId };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Нет связи с ПК: ${err.message}`
          : 'Нет связи с ПК по Wi-Fi',
    };
  }
}

export async function syncWithDesktopLan(params: {
  settings: MobileSettings;
  activities: ActivityInterval[];
  tags: TagDefinition[];
  rules: TagRule[];
  onImportBundle: (bundle: DeviceDayBundle) => Promise<number>;
  onImportTagsRules: (bundle: TagsRulesBundle) => Promise<void>;
}): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  const base = params.settings.lanSync.hostUrl.trim().replace(/\/+$/, '');
  const token = params.settings.lanSync.pairToken.trim();

  if (!base || !token) {
    return {
      ok: false,
      uploadedDays: 0,
      downloadedDays: 0,
      importedIntervals: 0,
      devicesFound: 1,
      syncedAt: nowIso,
      error: 'Сначала привяжи ПК (вставь код спаривания из ChronoLens на ПК)',
    };
  }

  try {
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // 1. Push our Android days + tags/rules to PC
    const localDates = getActiveDatesForDevice(
      params.activities,
      params.settings.deviceId,
      30
    );
    const localBundles = localDates
      .map((date) =>
        buildDeviceDayBundle(
          params.settings.deviceId,
          params.settings.deviceName,
          'android',
          date,
          params.activities,
          params.tags
        )
      )
      .filter((b) => b.activities.length > 0);

    const pushPayload = {
      deviceId: params.settings.deviceId,
      deviceName: params.settings.deviceName,
      platform: 'android',
      tagsRules: buildTagsRulesBundle(params.tags, params.rules, loadAiCorrections()),
      bundles: localBundles,
    };

    const res = await nativeHttp({
      url: `${base}/api/sync/exchange`,
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(pushPayload),
    });

    if (res.status < 200 || res.status >= 300) {
      return {
        ok: false,
        uploadedDays: 0,
        downloadedDays: 0,
        importedIntervals: 0,
        devicesFound: 1,
        syncedAt: nowIso,
        error: `Ошибка обмена с ПК (${res.status}): ${res.body.slice(0, 140)}`,
      };
    }

    const resp = JSON.parse(res.body) as {
      ok: boolean;
      tagsRules?: TagsRulesBundle;
      bundles?: DeviceDayBundle[];
    };

    if (resp.tagsRules?.version === 1) {
      await params.onImportTagsRules(resp.tagsRules);
    }

    let downloadedDays = 0;
    let importedIntervals = 0;
    const remoteDevices = new Set<string>();

    for (const bundle of resp.bundles ?? []) {
      if (bundle.deviceId === params.settings.deviceId) continue;
      remoteDevices.add(bundle.deviceId);
      const count = await params.onImportBundle(bundle);
      importedIntervals += count;
      downloadedDays++;
    }

    return {
      ok: true,
      uploadedDays: localBundles.length,
      downloadedDays,
      importedIntervals,
      devicesFound: remoteDevices.size + 1,
      syncedAt: nowIso,
    };
  } catch (err) {
    return {
      ok: false,
      uploadedDays: 0,
      downloadedDays: 0,
      importedIntervals: 0,
      devicesFound: 1,
      syncedAt: nowIso,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
