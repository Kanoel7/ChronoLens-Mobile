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
import { nativeHttp, startLoopbackOAuth } from './nativeBridge';
import {
  buildDeviceDayBundle,
  buildTagsRulesBundle,
  dayBundleFilename,
  DRIVE_FOLDER_NAME,
  getActiveDatesForDevice,
  parseDayBundleFilename,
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

const TOKEN_STORAGE_KEY = 'chronolens_gdrive_tokens_v1';

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string | null;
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

export function saveGoogleTokens(tokens: StoredGoogleTokens | null): void {
  if (!tokens) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  }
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

export async function signInGoogleDrive(
  clientId: string,
  clientSecret = ''
): Promise<{ ok: boolean; email?: string | null; error?: string }> {
  const trimmedId = clientId.trim();
  const trimmedSecret = clientSecret.trim();
  if (!trimmedId) {
    return {
      ok: false,
      error: 'Укажи Google OAuth Client ID (Desktop app) в настройках Google Drive Sync.',
    };
  }

  try {
    const verifier = randomBase64Url(48);
    const challenge = await sha256Base64Url(verifier);
    const state = randomBase64Url(16);

    const params = new URLSearchParams({
      client_id: trimmedId,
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

    const tokenParams = new URLSearchParams({
      client_id: trimmedId,
      code: callback.code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: OAUTH_REDIRECT,
    });
    if (trimmedSecret) {
      tokenParams.set('client_secret', trimmedSecret);
    }

    const tokenRes = await nativeHttp({
      url: GOOGLE_TOKEN_URL,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    if (tokenRes.status < 200 || tokenRes.status >= 300) {
      if (tokenRes.body.includes('client_secret is missing')) {
        return {
          ok: false,
          error:
            'Google требует Client Secret для Desktop-ключа. Скопируй Client Secret (GOCSPX-...) из Google Cloud Console и вставь в поле ниже.',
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

    let email: string | null = null;
    try {
      const uRes = await nativeHttp({
        url: GOOGLE_USERINFO_URL,
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (uRes.status >= 200 && uRes.status < 300) {
        const uJson = JSON.parse(uRes.body) as { email?: string };
        email = uJson.email ?? null;
      }
    } catch {
      // optional
    }

    saveGoogleTokens({
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3500) * 1000,
      email,
    });

    return { ok: true, email };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function getValidAccessToken(clientId: string, clientSecret = ''): Promise<string> {
  const tokens = loadGoogleTokens();
  if (!tokens) throw new Error('Google Drive не подключён');
  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }
  if (!tokens.refreshToken) {
    throw new Error('Токен Google истёк — войди снова');
  }

  const refreshParams = new URLSearchParams({
    client_id: clientId.trim(),
    refresh_token: tokens.refreshToken,
    grant_type: 'refresh_token',
  });
  if (clientSecret.trim()) {
    refreshParams.set('client_secret', clientSecret.trim());
  }

  const res = await nativeHttp({
    url: GOOGLE_TOKEN_URL,
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: refreshParams.toString(),
  });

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
}

async function ensureSyncFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const res = await nativeHttp({
    url: `${DRIVE_FILES_URL}?q=${q}&fields=files(id,name)&spaces=drive`,
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive folder query failed (${res.status})`);
  }
  const data = JSON.parse(res.body) as { files?: DriveFileEntry[] };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await nativeHttp({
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
  return created.id;
}

async function listFolderFiles(
  accessToken: string,
  folderId: string
): Promise<DriveFileEntry[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const res = await nativeHttp({
    url: `${DRIVE_FILES_URL}?q=${q}&fields=files(id,name,modifiedTime)&pageSize=400`,
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive list failed (${res.status})`);
  }
  const data = JSON.parse(res.body) as { files?: DriveFileEntry[] };
  return data.files ?? [];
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
    const res = await nativeHttp({
      url: `${DRIVE_UPLOAD_URL}/${existingId}?uploadType=media`,
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: jsonStr,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Drive update ${filename} failed (${res.status})`);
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

  const res = await nativeHttp({
    url: `${DRIVE_UPLOAD_URL}?uploadType=multipart`,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Drive create ${filename} failed (${res.status})`);
  }
}

async function downloadJsonFile<T>(accessToken: string, fileId: string): Promise<T> {
  const res = await nativeHttp({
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
  onImportTagsRules: (bundle: TagsRulesBundle) => Promise<void>;
}): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  try {
    const token = await getValidAccessToken(
      params.settings.googleDrive.clientId,
      params.settings.googleDrive.clientSecret
    );
    const folderId = await ensureSyncFolder(token);
    const files = await listFolderFiles(token, folderId);
    const byName = new Map(files.map((f) => [f.name, f]));

    // 1. Download & merge remote Tags + Rules first
    const remoteTagsFile = byName.get(TAGS_RULES_FILENAME);
    if (remoteTagsFile) {
      const remoteTags = await downloadJsonFile<TagsRulesBundle>(token, remoteTagsFile.id);
      if (remoteTags?.version === 1) {
        await params.onImportTagsRules(remoteTags);
      }
    }

    // Upload merged tags + rules + AI corrections
    const localTagsBundle = buildTagsRulesBundle(params.tags, params.rules, loadAiCorrections());
    await uploadJsonFile(
      token,
      folderId,
      TAGS_RULES_FILENAME,
      remoteTagsFile?.id,
      localTagsBundle
    );

    // 2. Upload this Android device's active days (last 30 days)
    const localDates = getActiveDatesForDevice(
      params.activities,
      params.settings.deviceId,
      30
    );
    let uploadedDays = 0;
    for (const date of localDates) {
      const bundle = buildDeviceDayBundle(
        params.settings.deviceId,
        params.settings.deviceName,
        'android',
        date,
        params.activities,
        params.tags
      );
      if (bundle.activities.length === 0) continue;
      const fname = dayBundleFilename(params.settings.deviceId, date);
      await uploadJsonFile(token, folderId, fname, byName.get(fname)?.id, bundle);
      uploadedDays++;
    }

    // 3. Download all OTHER devices' day bundles (PC Windows, other phones, etc.)
    let downloadedDays = 0;
    let importedIntervals = 0;
    const remoteDevices = new Set<string>();

    for (const f of files) {
      const parsed = parseDayBundleFilename(f.name);
      if (!parsed) continue;
      if (parsed.deviceId === params.settings.deviceId) continue;
      const bundle = await downloadJsonFile<DeviceDayBundle>(token, f.id);
      if (bundle?.version !== 1) continue;
      remoteDevices.add(bundle.deviceId);
      const count = await params.onImportBundle(bundle);
      importedIntervals += count;
      downloadedDays++;
    }

    return {
      ok: true,
      uploadedDays,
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
