import {
  ActivityInterval,
  DeviceArchiveBundle,
  DeviceDayBundle,
  DeviceSyncManifest,
  MobileSettings,
  SyncResult,
  TagDefinition,
  TagRule,
  TagsRulesBundle,
} from '../types/chronolens';
import { loadAiCorrections } from './aiService';
import {
  isNativeGoogleAuthAvailable,
  nativeGoogleDriveAuthorize,
  nativeGoogleDriveClearToken,
  nativeHttp,
  startLoopbackOAuth,
} from './nativeBridge';
import {
  archiveBundleFilename,
  buildDeviceDayBundle,
  buildDeviceYearlyArchives,
  buildTagsRulesBundle,
  computePayloadFingerprint,
  dayBundleFilename,
  DRIVE_FOLDER_NAME,
  getActiveDatesForDevice,
  getRecentCutoffDate,
  manifestFilename,
  parseArchiveBundleFilename,
  parseDayBundleFilename,
  parseManifestFilename,
  RECENT_DAY_WINDOW,
  TAGS_RULES_FILENAME,
} from './syncProtocol';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';
const OAUTH_PORT = 43825;
const OAUTH_REDIRECT = `http://127.0.0.1:${OAUTH_PORT}/oauth/google`;
const SYNC_CONCURRENCY = 4;

// Built-in ChronoLens public OAuth Client ID + stateless Cloudflare Worker token exchange
// (GOOGLE_CLIENT_SECRET never leaves Cloudflare Secrets; stores zero user data).
export const BUILTIN_GOOGLE_CLIENT_ID =
  '270216637869-okrr51tt48hlj0o891cb7lqu61d23p13.apps.googleusercontent.com';
export const BUILTIN_OAUTH_PROXY_URL =
  'https://chronolens-oauth.nhvwjfjbx.workers.dev/oauth/google/token';

const TOKEN_STORAGE_KEY = 'chronolens_gdrive_tokens_v1';
const IMPORTED_VERSIONS_KEY = 'chronolens_gdrive_imported_v2';

export type GoogleAuthMode = 'native-android' | 'builtin-proxy' | 'custom-byok';

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string | null;
  authMode?: GoogleAuthMode;
}

export function loadGoogleTokens(): StoredGoogleTokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredGoogleTokens;
  } catch {
    return null;
  }
}

export function getGoogleAuthMode(customClientId = ''): GoogleAuthMode | null {
  const tokens = loadGoogleTokens();
  if (!tokens?.accessToken) return null;
  if (tokens.authMode) return tokens.authMode;
  return customClientId.trim() ? 'custom-byok' : 'builtin-proxy';
}

export function saveGoogleTokens(tokens: StoredGoogleTokens | null): void {
  if (!tokens) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  }
}

function loadImportedFileVersions(): Record<string, string> {
  try {
    const raw = localStorage.getItem(IMPORTED_VERSIONS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function saveImportedFileVersions(map: Record<string, string>): void {
  localStorage.setItem(IMPORTED_VERSIONS_KEY, JSON.stringify(map));
}

export function clearImportedFileVersionsCache(): void {
  localStorage.removeItem(IMPORTED_VERSIONS_KEY);
}

export async function signOutGoogleDrive(): Promise<void> {
  const existing = loadGoogleTokens();
  if (existing?.authMode === 'native-android' && existing.accessToken) {
    await nativeGoogleDriveClearToken(existing.accessToken);
  }
  saveGoogleTokens(null);
  clearImportedFileVersionsCache();
}

function randomBase64Url(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sha256Base64Url(plain: string): Promise<string> {
  const enc = new TextEncoder().encode(plain);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function httpWithRetry(
  opts: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: string;
  },
  attempts = 3
): Promise<{ status: number; body: string }> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await nativeHttp(opts);
      if (
        (res.status >= 200 && res.status < 300) ||
        (res.status < 500 && res.status !== 429 && res.status !== 408)
      ) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}: ${res.body.slice(0, 120)}`);
    } catch (err) {
      lastErr = err;
    }
    if (i < attempts - 1) {
      await sleep(350 * Math.pow(2, i));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}

export function parseGoogleCredentialsJson(raw: string): {
  clientId?: string;
  clientSecret?: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as {
      installed?: { client_id?: string; client_secret?: string };
      web?: { client_id?: string; client_secret?: string };
      client_id?: string;
      client_secret?: string;
    };
    const root = parsed.installed || parsed.web || parsed;
    if (root.client_id || root.client_secret) {
      return {
        clientId: root.client_id?.trim(),
        clientSecret: root.client_secret?.trim(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchGoogleEmail(accessToken: string): Promise<string | null> {
  try {
    const uRes = await httpWithRetry({
      url: GOOGLE_USERINFO_URL,
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (uRes.status >= 200 && uRes.status < 300) {
      const uJson = JSON.parse(uRes.body) as { email?: string };
      return uJson.email ?? null;
    }
  } catch {
    // optional
  }
  return null;
}

/**
 * 1-tap Google Drive Sign-In:
 * 1. If user explicitly set a custom OAuth Client ID (Advanced BYOK), uses it directly.
 * 2. On Android with Google Play Services, tries native 1-tap AuthorizationClient first (no browser!).
 * 3. Falls back seamlessly to built-in ChronoLens OAuth via stateless Cloudflare Worker proxy.
 */
export async function signInGoogleDrive(
  customClientId = '',
  customClientSecret = ''
): Promise<{ ok: boolean; email?: string | null; error?: string }> {
  const trimmedCustomId = customClientId.trim();
  const trimmedCustomSecret = customClientSecret.trim();

  // 1. Native Android 1-tap Google Authorization (when no custom BYOK key is set)
  if (!trimmedCustomId && (await isNativeGoogleAuthAvailable())) {
    const nativeRes = await nativeGoogleDriveAuthorize(true);
    if (nativeRes.ok && nativeRes.accessToken) {
      const email = await fetchGoogleEmail(nativeRes.accessToken);
      clearImportedFileVersionsCache();
      saveGoogleTokens({
        accessToken: nativeRes.accessToken,
        expiresAt: Date.now() + 50 * 60_000,
        email,
        authMode: 'native-android',
      });
      return { ok: true, email };
    }
    if (nativeRes.cancelled) {
      return { ok: false, error: nativeRes.error || 'Вход через Google отменён.' };
    }
  }

  // 2. Browser PKCE OAuth (either built-in ChronoLens Worker proxy or user's custom BYOK key)
  const useCustom = Boolean(trimmedCustomId);
  const clientId = useCustom ? trimmedCustomId : BUILTIN_GOOGLE_CLIENT_ID;

  try {
    const verifier = randomBase64Url(48);
    const challenge = await sha256Base64Url(verifier);
    const state = randomBase64Url(16);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: OAUTH_REDIRECT,
      response_type: 'code',
      scope: DRIVE_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    });

    const authUrl = `${GOOGLE_AUTH_URL}?${params.toString()}`;
    const callback = await startLoopbackOAuth({
      authUrl,
      port: OAUTH_PORT,
      callbackPath: '/oauth/google',
    });

    if (!callback.ok || !callback.code) {
      return { ok: false, error: callback.error || 'Авторизация Google отменена' };
    }
    if (callback.state && callback.state !== state) {
      return { ok: false, error: 'Неверный OAuth state' };
    }

    let tokenRes: { status: number; body: string };
    if (useCustom) {
      const tokenParams = new URLSearchParams({
        client_id: trimmedCustomId,
        code: callback.code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: OAUTH_REDIRECT,
      });
      if (trimmedCustomSecret) {
        tokenParams.set('client_secret', trimmedCustomSecret);
      }
      tokenRes = await httpWithRetry({
        url: GOOGLE_TOKEN_URL,
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
      });
    } else {
      tokenRes = await httpWithRetry({
        url: BUILTIN_OAUTH_PROXY_URL,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: callback.code,
          code_verifier: verifier,
          redirect_uri: OAUTH_REDIRECT,
        }),
      });
    }

    if (tokenRes.status < 200 || tokenRes.status >= 300) {
      if (tokenRes.body.includes('client_secret is missing')) {
        return {
          ok: false,
          error:
            'Google требует Client Secret для своего Desktop-ключа. Вставь Client Secret (GOCSPX-...) или очисти поля, чтобы использовать встроенный вход.',
        };
      }
      return {
        ok: false,
        error: `Google token error (${tokenRes.status}): ${tokenRes.body.slice(0, 180)}`,
      };
    }

    const tokenJson = JSON.parse(tokenRes.body) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    const email = await fetchGoogleEmail(tokenJson.access_token);
    clearImportedFileVersionsCache();
    saveGoogleTokens({
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3500) * 1000,
      email,
      authMode: useCustom ? 'custom-byok' : 'builtin-proxy',
    });

    return { ok: true, email };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function getValidAccessToken(clientId = '', clientSecret = ''): Promise<string> {
  const tokens = loadGoogleTokens();
  if (!tokens) throw new Error('Google Drive не подключён');
  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }

  if (tokens.authMode === 'native-android') {
    const refreshed = await nativeGoogleDriveAuthorize(false);
    if (refreshed.ok && refreshed.accessToken) {
      const updated: StoredGoogleTokens = {
        ...tokens,
        accessToken: refreshed.accessToken,
        expiresAt: Date.now() + 50 * 60_000,
      };
      saveGoogleTokens(updated);
      return updated.accessToken;
    }
    throw new Error('Сессия Google истекла — нажми «Войти через Google» снова');
  }

  if (!tokens.refreshToken) {
    throw new Error('Токен Google истёк — войди снова');
  }

  let res: { status: number; body: string };
  if (tokens.authMode === 'builtin-proxy' || !clientId.trim()) {
    res = await httpWithRetry({
      url: BUILTIN_OAUTH_PROXY_URL,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
      }),
    });
  } else {
    const refreshParams = new URLSearchParams({
      client_id: clientId.trim(),
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });
    if (clientSecret.trim()) {
      refreshParams.set('client_secret', clientSecret.trim());
    }
    res = await httpWithRetry({
      url: GOOGLE_TOKEN_URL,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: refreshParams.toString(),
    });
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Не удалось обновить Google токен (${res.status})`);
  }

  const parsed = JSON.parse(res.body) as { access_token: string; expires_in?: number };
  const updated: StoredGoogleTokens = {
    ...tokens,
    accessToken: parsed.access_token,
    expiresAt: Date.now() + (parsed.expires_in ?? 3500) * 1000,
  };
  saveGoogleTokens(updated);
  return updated.accessToken;
}

interface DriveFileEntry {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

/**
 * Finds ALL non-trashed `ChronoLens` folders oldest-first so PC & Android deterministically
 * use the same canonical folder and still read files from any historical duplicate folder.
 */
async function ensureSyncFolders(
  accessToken: string
): Promise<{ primaryId: string; allFolderIds: string[] }> {
  const q = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const res = await httpWithRetry({
    url: `${DRIVE_FILES_URL}?q=${q}&orderBy=createdTime+asc&fields=files(id,name,createdTime)&spaces=drive&pageSize=20`,
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive folder query failed (${res.status})`);
  }
  const data = JSON.parse(res.body) as { files?: DriveFileEntry[] };
  if (data.files && data.files.length > 0) {
    const ids = data.files.map((f) => f.id);
    return { primaryId: ids[0], allFolderIds: ids };
  }

  const createRes = await httpWithRetry({
    url: DRIVE_FILES_URL,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (createRes.status < 200 || createRes.status >= 300) {
    throw new Error(`Drive folder creation failed (${createRes.status})`);
  }
  const created = JSON.parse(createRes.body) as { id: string };
  return { primaryId: created.id, allFolderIds: [created.id] };
}

async function listAllFolderFiles(
  accessToken: string,
  folderIds: string[]
): Promise<DriveFileEntry[]> {
  const byName = new Map<string, DriveFileEntry>();
  for (const folderId of folderIds) {
    let pageToken: string | undefined;
    do {
      const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
      const url =
        `${DRIVE_FILES_URL}?q=${q}&fields=nextPageToken,files(id,name,modifiedTime,size)&pageSize=1000` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
      const res = await httpWithRetry({
        url,
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Drive list failed (${res.status})`);
      }
      const data = JSON.parse(res.body) as {
        files?: DriveFileEntry[];
        nextPageToken?: string;
      };
      for (const f of data.files ?? []) {
        const prev = byName.get(f.name);
        if (!prev || (f.modifiedTime || '') > (prev.modifiedTime || '')) {
          byName.set(f.name, f);
        }
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
  }
  return Array.from(byName.values());
}

async function uploadJsonFile(
  accessToken: string,
  folderId: string,
  filename: string,
  existingId: string | undefined,
  payload: unknown
): Promise<void> {
  const jsonStr = JSON.stringify(payload);
  if (existingId) {
    const res = await httpWithRetry({
      url: `${DRIVE_UPLOAD_URL}/${existingId}?uploadType=media`,
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: jsonStr,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Drive update ${filename} failed (${res.status}): ${res.body.slice(0, 120)}`);
    }
    return;
  }

  const boundary = 'chronolens_sync_boundary_7f92a';
  const meta = JSON.stringify({
    name: filename,
    parents: [folderId],
    mimeType: 'application/json',
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${meta}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonStr}\r\n` +
    `--${boundary}--`;

  const res = await httpWithRetry({
    url: `${DRIVE_UPLOAD_URL}?uploadType=multipart`,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive create ${filename} failed (${res.status}): ${res.body.slice(0, 120)}`);
  }
}

async function downloadJsonFile<T>(accessToken: string, fileId: string): Promise<T> {
  const res = await httpWithRetry({
    url: `${DRIVE_FILES_URL}/${fileId}?alt=media`,
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive download failed (${res.status})`);
  }
  return JSON.parse(res.body) as T;
}

export async function syncWithGoogleDrive(params: {
  settings: MobileSettings;
  activities: ActivityInterval[];
  tags: TagDefinition[];
  rules: TagRule[];
  onImportBundle: (bundle: DeviceDayBundle) => Promise<number>;
  onImportArchive: (archive: DeviceArchiveBundle) => Promise<number>;
  onImportTagsRules: (bundle: TagsRulesBundle) => Promise<void>;
  onProgress?: (label: string) => void;
}): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  const report = (label: string) => params.onProgress?.(label);

  try {
    report('Подключение к Google Диску...');
    const token = await getValidAccessToken(
      params.settings.googleDrive.clientId,
      params.settings.googleDrive.clientSecret
    );
    const { primaryId: folderId, allFolderIds } = await ensureSyncFolders(token);
    const files = await listAllFolderFiles(token, allFolderIds);
    const byName = new Map(files.map((f) => [f.name, f]));

    let uploadedDays = 0;
    let uploadedArchives = 0;
    let downloadedDays = 0;
    let downloadedArchives = 0;
    let skippedFiles = 0;
    let failedFiles = 0;
    let importedIntervals = 0;

    // 1. Download & merge remote Tags + Rules + AI corrections
    report('Синхронизация тегов и правил...');
    const remoteTagsFile = byName.get(TAGS_RULES_FILENAME);
    if (remoteTagsFile) {
      try {
        const remoteTags = await downloadJsonFile<TagsRulesBundle>(token, remoteTagsFile.id);
        if (remoteTags?.version === 1) {
          await params.onImportTagsRules(remoteTags);
        }
      } catch {
        failedFiles++;
      }
    }

    const localTagsBundle = buildTagsRulesBundle(params.tags, params.rules, loadAiCorrections());
    await uploadJsonFile(
      token,
      folderId,
      TAGS_RULES_FILENAME,
      remoteTagsFile?.id,
      localTagsBundle
    );

    // 2. Load our own previous upload manifest so unchanged days/years are skipped!
    const myId = params.settings.deviceId;
    const myManifestName = manifestFilename(myId);
    const existingManifestFile = byName.get(myManifestName);
    let prevManifest: DeviceSyncManifest | null = null;
    if (existingManifestFile) {
      try {
        const parsed = await downloadJsonFile<DeviceSyncManifest>(token, existingManifestFile.id);
        if (parsed?.version === 2 && parsed.files) prevManifest = parsed;
      } catch {
        // treat as fresh manifest
      }
    }

    const cutoffDate = getRecentCutoffDate(RECENT_DAY_WINDOW);
    const nextManifest: DeviceSyncManifest = {
      version: 2,
      deviceId: myId,
      deviceName: params.settings.deviceName,
      platform: 'android',
      updatedAt: nowIso,
      recentCutoffDate: cutoffDate,
      files: {},
    };

    // 3. Upload this Android device's recent days NEWEST FIRST (today first!)
    const localDates = getActiveDatesForDevice(
      params.activities,
      myId,
      RECENT_DAY_WINDOW,
      cutoffDate
    );
    const dayUploadTasks: Array<{
      fname: string;
      hash: string;
      count: number;
      bundle: DeviceDayBundle;
    }> = [];

    for (const date of localDates) {
      const bundle = buildDeviceDayBundle(
        myId,
        params.settings.deviceName,
        'android',
        date,
        params.activities,
        params.tags
      );
      if (bundle.activities.length === 0) continue;
      const fname = dayBundleFilename(myId, date);
      const hash = computePayloadFingerprint(bundle.activities);
      const unchanged =
        Boolean(byName.get(fname)) && prevManifest?.files?.[fname]?.hash === hash;
      if (unchanged) {
        nextManifest.files[fname] = prevManifest!.files[fname];
        skippedFiles++;
      } else {
        dayUploadTasks.push({ fname, hash, count: bundle.activities.length, bundle });
      }
    }

    if (dayUploadTasks.length > 0) {
      report(`Отправка данных Android (${dayUploadTasks.length} дн)...`);
      await runWithConcurrency(dayUploadTasks, SYNC_CONCURRENCY, async (task) => {
        try {
          await uploadJsonFile(token, folderId, task.fname, byName.get(task.fname)?.id, task.bundle);
          nextManifest.files[task.fname] = {
            hash: task.hash,
            count: task.count,
            updatedAt: nowIso,
          };
          uploadedDays++;
        } catch {
          failedFiles++;
        }
      });
    }

    // 4. Upload any Android history older than 30 days as yearly archives
    const localArchives = buildDeviceYearlyArchives(
      myId,
      params.settings.deviceName,
      'android',
      cutoffDate,
      params.activities,
      params.tags
    );
    const archUploadTasks: Array<{
      fname: string;
      hash: string;
      count: number;
      archive: DeviceArchiveBundle;
    }> = [];

    for (const arch of localArchives) {
      const fname = archiveBundleFilename(myId, arch.year);
      const hash = computePayloadFingerprint({
        fromDate: arch.fromDate,
        toDate: arch.toDate,
        rows: arch.rows,
      });
      const unchanged =
        Boolean(byName.get(fname)) && prevManifest?.files?.[fname]?.hash === hash;
      if (unchanged) {
        nextManifest.files[fname] = prevManifest!.files[fname];
        skippedFiles++;
      } else {
        archUploadTasks.push({ fname, hash, count: arch.rows.length, archive: arch });
      }
    }

    if (archUploadTasks.length > 0) {
      report(`Отправка архивов Android (${archUploadTasks.length})...`);
      await runWithConcurrency(archUploadTasks, SYNC_CONCURRENCY, async (task) => {
        try {
          await uploadJsonFile(token, folderId, task.fname, byName.get(task.fname)?.id, task.archive);
          nextManifest.files[task.fname] = {
            hash: task.hash,
            count: task.count,
            updatedAt: nowIso,
          };
          uploadedArchives++;
        } catch {
          failedFiles++;
        }
      });
    }

    if (uploadedDays > 0 || uploadedArchives > 0 || !existingManifestFile) {
      try {
        await uploadJsonFile(
          token,
          folderId,
          myManifestName,
          existingManifestFile?.id,
          nextManifest
        );
      } catch {
        // non-fatal
      }
    }

    // 5. Inspect remote device manifests (to skip stale day files already folded into yearly archives)
    const remoteCutoffs = new Map<string, string>();
    for (const f of files) {
      const mParsed = parseManifestFilename(f.name);
      if (!mParsed || mParsed.deviceId === myId) continue;
      try {
        const m = await downloadJsonFile<DeviceSyncManifest>(token, f.id);
        if (m?.version === 2 && m.recentCutoffDate) {
          remoteCutoffs.set(mParsed.deviceId, m.recentCutoffDate);
        }
      } catch {
        // optional
      }
    }

    // 6. Download ALL other devices' day bundles (NEWEST FIRST — today first!) & yearly archives
    const importedVersions = loadImportedFileVersions();
    const localDeviceSet = new Set(params.activities.map((a) => a.deviceId));
    const remoteDevices = new Set<string>();

    const remoteDayFiles: Array<{ file: DriveFileEntry; deviceId: string; date: string }> = [];
    const remoteArchiveFiles: Array<{ file: DriveFileEntry; deviceId: string; year: string }> = [];

    for (const f of files) {
      const dayParsed = parseDayBundleFilename(f.name);
      if (dayParsed && dayParsed.deviceId !== myId) {
        remoteDevices.add(dayParsed.deviceId);
        // If remote device has yearly archives, skip stale old daily files already inside archives
        const rCutoff = remoteCutoffs.get(dayParsed.deviceId);
        if (rCutoff && dayParsed.date < rCutoff) {
          const hasArchiveForYear = files.some(
            (af) => af.name === archiveBundleFilename(dayParsed.deviceId, dayParsed.date.slice(0, 4))
          );
          if (hasArchiveForYear) continue;
        }
        remoteDayFiles.push({ file: f, ...dayParsed });
        continue;
      }
      const archParsed = parseArchiveBundleFilename(f.name);
      if (archParsed && archParsed.deviceId !== myId) {
        remoteDevices.add(archParsed.deviceId);
        remoteArchiveFiles.push({ file: f, ...archParsed });
      }
    }

    // ALWAYS download NEWEST days first (today -> yesterday -> ...), then newest archives first!
    remoteDayFiles.sort((a, b) => b.date.localeCompare(a.date));
    remoteArchiveFiles.sort((a, b) => b.year.localeCompare(a.year));

    let doneDays = 0;
    const totalDays = remoteDayFiles.length;
    await runWithConcurrency(remoteDayFiles, SYNC_CONCURRENCY, async ({ file, deviceId }) => {
      const versionKey = `${file.modifiedTime || ''}:${file.size || ''}`;
      if (importedVersions[file.name] === versionKey && localDeviceSet.has(deviceId)) {
        skippedFiles++;
        doneDays++;
        return;
      }
      try {
        report(`Загрузка ПК: ${doneDays + 1}/${totalDays} дн...`);
        const bundle = await downloadJsonFile<DeviceDayBundle>(token, file.id);
        if (bundle?.version !== 1) return;
        const count = await params.onImportBundle(bundle);
        importedIntervals += count;
        importedVersions[file.name] = versionKey;
        localDeviceSet.add(deviceId);
        downloadedDays++;
      } catch {
        failedFiles++;
      } finally {
        doneDays++;
      }
    });

    let doneArch = 0;
    const totalArch = remoteArchiveFiles.length;
    await runWithConcurrency(remoteArchiveFiles, 2, async ({ file, deviceId, year }) => {
      const versionKey = `${file.modifiedTime || ''}:${file.size || ''}`;
      if (importedVersions[file.name] === versionKey && localDeviceSet.has(deviceId)) {
        skippedFiles++;
        doneArch++;
        return;
      }
      try {
        report(`Архив истории ${year} (${doneArch + 1}/${totalArch})...`);
        const archive = await downloadJsonFile<DeviceArchiveBundle>(token, file.id);
        if (archive?.version !== 2 || archive.kind !== 'archive') return;
        const count = await params.onImportArchive(archive);
        importedIntervals += count;
        importedVersions[file.name] = versionKey;
        localDeviceSet.add(deviceId);
        downloadedArchives++;
      } catch {
        failedFiles++;
      } finally {
        doneArch++;
      }
    });

    saveImportedFileVersions(importedVersions);

    return {
      ok: true,
      uploadedDays,
      uploadedArchives,
      downloadedDays,
      downloadedArchives,
      skippedFiles,
      failedFiles,
      importedIntervals,
      devicesFound: remoteDevices.size + 1,
      syncedAt: nowIso,
    };
  } catch (err) {
    return {
      ok: false,
      uploadedDays: 0,
      uploadedArchives: 0,
      downloadedDays: 0,
      downloadedArchives: 0,
      skippedFiles: 0,
      failedFiles: 0,
      importedIntervals: 0,
      devicesFound: 1,
      syncedAt: nowIso,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
