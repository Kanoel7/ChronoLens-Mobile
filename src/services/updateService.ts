import { registerPlugin } from '@capacitor/core';
import { isNativeAndroid, nativeHttp } from './nativeBridge';

const GITHUB_REPO = 'Kanoel7/ChronoLens-Mobile';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const LAST_CHECK_KEY = 'chronolens_mobile_last_update_check_ts';
export const FALLBACK_APP_VERSION = '1.0.2';

export interface MobileUpdateInfo {
  ok: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseName: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  apkUrl: string | null;
  apkFileName: string | null;
  apkSizeBytes: number | null;
  checkedAt: string;
  error?: string;
}

export interface DownloadProgressEvent {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

interface ChronoUpdaterNative {
  getAppVersion(): Promise<{ versionName: string; versionCode: number }>;
  canInstallPackages(): Promise<{ canInstall: boolean }>;
  openInstallUnknownAppsSettings(): Promise<void>;
  downloadAndInstallApk(opts: {
    url: string;
    fileName: string;
  }): Promise<{ ok: boolean; needsPermission?: boolean; path?: string; error?: string }>;
  addListener(
    eventName: 'updateProgress',
    cb: (evt: DownloadProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const ChronoUpdater = registerPlugin<ChronoUpdaterNative>('ChronoUpdater');

export function compareSemver(a: string, b: string): number {
  const clean = (s: string) =>
    s
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function getCurrentAppVersion(): Promise<string> {
  if (isNativeAndroid()) {
    try {
      const info = await ChronoUpdater.getAppVersion();
      if (info?.versionName) return info.versionName;
    } catch {
      // fallback
    }
  }
  return FALLBACK_APP_VERSION;
}

export function shouldAutoCheckUpdates(cooldownMs = 2 * 3_600_000): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_CHECK_KEY) || '0');
    return Date.now() - last > cooldownMs;
  } catch {
    return true;
  }
}

export async function checkForMobileUpdates(): Promise<MobileUpdateInfo> {
  const currentVersion = await getCurrentAppVersion();
  const checkedAt = new Date().toISOString();
  try {
    localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
  } catch {
    // ignore
  }

  try {
    const res = await nativeHttp({
      url: LATEST_RELEASE_API,
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ChronoLens-Android',
      },
    });
    if (res.status < 200 || res.status >= 300) {
      return {
        ok: false,
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseName: null,
        releaseNotes: null,
        releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
        apkUrl: null,
        apkFileName: null,
        apkSizeBytes: null,
        checkedAt,
        error: `GitHub API ответил ${res.status}`,
      };
    }

    const json = JSON.parse(res.body) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{
        name: string;
        browser_download_url: string;
        size?: number;
      }>;
    };

    const rawTag = (json.tag_name || '').replace(/^v/i, '').trim();
    const apkAsset = (json.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'));
    const updateAvailable = Boolean(rawTag && compareSemver(rawTag, currentVersion) > 0);

    return {
      ok: true,
      currentVersion,
      latestVersion: rawTag || null,
      updateAvailable,
      releaseName: json.name || (rawTag ? `ChronoLens Android v${rawTag}` : null),
      releaseNotes: json.body || null,
      releaseUrl: json.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      apkUrl: apkAsset?.browser_download_url || null,
      apkFileName: apkAsset?.name || (rawTag ? `ChronoLens-Android-v${rawTag}.apk` : null),
      apkSizeBytes: apkAsset?.size ?? null,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
      apkUrl: null,
      apkFileName: null,
      apkSizeBytes: null,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function installMobileUpdate(
  apkUrl: string,
  fileName: string,
  onProgress?: (evt: DownloadProgressEvent) => void
): Promise<{ ok: boolean; needsPermission?: boolean; error?: string }> {
  if (!isNativeAndroid()) {
    window.open(apkUrl, '_blank');
    return { ok: true };
  }

  let listener: { remove: () => Promise<void> } | null = null;
  if (onProgress) {
    listener = await ChronoUpdater.addListener('updateProgress', onProgress);
  }
  try {
    return await ChronoUpdater.downloadAndInstallApk({ url: apkUrl, fileName });
  } finally {
    await listener?.remove();
  }
}

export async function openInstallPermissionSettings(): Promise<void> {
  if (isNativeAndroid()) {
    await ChronoUpdater.openInstallUnknownAppsSettings();
  }
}
