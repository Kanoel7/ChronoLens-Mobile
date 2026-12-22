import {
  ActivityInterval,
  AiCorrectionRecord,
  AiTagRunResult,
  DayTimelineData,
  MobileSettings,
  PeriodRecapResult,
  TagDefinition,
  TagRule,
} from '../types/chronolens';
import { formatDuration, formatTime, hashColor } from '../lib/format';
import { nativeHttp, startLoopbackOAuth } from './nativeBridge';

const OPENAI_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';
const OPENAI_AUTH_URL = 'https://auth.openai.com/oauth/authorize';
const OPENAI_TOKEN_URL = 'https://auth.openai.com/oauth/token';
const CODEX_RESPONSES_URL = 'https://chatgpt.com/backend-api/codex/responses';
const CHATGPT_OAUTH_PORT = 1455;
const CHATGPT_REDIRECT_URI = `http://localhost:${CHATGPT_OAUTH_PORT}/auth/callback`;
const CHATGPT_TOKENS_KEY = 'chronolens_chatgpt_tokens_v1';
const AI_CORRECTIONS_KEY = 'chronolens_ai_corrections_v1';

export function loadAiCorrections(): AiCorrectionRecord[] {
  try {
    const raw = localStorage.getItem(AI_CORRECTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AiCorrectionRecord[]) : [];
  } catch {
    return [];
  }
}

function saveAiCorrections(list: AiCorrectionRecord[]): void {
  try {
    localStorage.setItem(AI_CORRECTIONS_KEY, JSON.stringify(list.slice(0, 80)));
  } catch {
    // ignore storage limits
  }
}

export function recordAiCorrection(params: {
  wrongTag: string;
  correctTag: string;
  startTs: number;
  endTs: number;
  allActivities: ActivityInterval[];
  notes?: string | null;
}): void {
  const { wrongTag, correctTag, startTs, endTs, allActivities, notes } = params;
  if (!wrongTag || !correctTag || wrongTag.toLowerCase() === correctTag.toLowerCase()) return;

  const overlappingApps = allActivities
    .filter((a) => a.track === 'app' && a.endTs > startTs && a.startTs < endTs)
    .sort((a, b) => (b.endTs - b.startTs) - (a.endTs - a.startTs));

  const appSet = new Set<string>();
  const titleSet = new Set<string>();
  for (const a of overlappingApps) {
    if (appSet.size < 5) appSet.add(a.name);
    if (a.detail && titleSet.size < 3) {
      const clean = a.detail.trim().slice(0, 80);
      if (clean) titleSet.add(clean);
    }
  }
  const apps = Array.from(appSet);
  if (apps.length === 0) return;

  const appsKey = apps.join(', ').toLowerCase();
  const list = loadAiCorrections().filter(
    (c) =>
      !(
        c.wrongTag.toLowerCase() === wrongTag.toLowerCase() &&
        c.correctTag.toLowerCase() === correctTag.toLowerCase() &&
        c.apps.join(', ').toLowerCase() === appsKey
      )
  );
  list.unshift({
    wrongTag,
    correctTag,
    apps,
    sampleTitles: Array.from(titleSet),
    notes: notes ?? null,
    createdAt: new Date().toISOString(),
  });
  saveAiCorrections(list);
}

export function mergeImportedCorrections(incoming?: AiCorrectionRecord[]): void {
  if (!incoming || incoming.length === 0) return;
  const list = loadAiCorrections();
  const seen = new Set(
    list.map((c) => `${c.wrongTag.toLowerCase()}|${c.correctTag.toLowerCase()}|${c.apps.join(', ').toLowerCase()}`)
  );
  let changed = false;
  for (const c of incoming) {
    if (!c.wrongTag || !c.correctTag || !c.apps?.length) continue;
    const key = `${c.wrongTag.toLowerCase()}|${c.correctTag.toLowerCase()}|${c.apps.join(', ').toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      list.push(c);
      changed = true;
    }
  }
  if (changed) saveAiCorrections(list);
}

export function getRelevantAiCorrections(dayAppNames: string[], limit = 15): AiCorrectionRecord[] {
  const daySet = new Set(dayAppNames.map((n) => n.toLowerCase()));
  return loadAiCorrections()
    .map((c, idx) => ({
      c,
      idx,
      overlap: c.apps.reduce((acc, a) => acc + (daySet.has(a.toLowerCase()) ? 1 : 0), 0),
    }))
    .sort((a, b) => (b.overlap !== a.overlap ? b.overlap - a.overlap : a.idx - b.idx))
    .slice(0, limit)
    .map((x) => x.c);
}

interface ChatGptTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string | null;
  accountId: string | null;
}

export function loadChatGptTokens(): ChatGptTokens | null {
  try {
    const raw = localStorage.getItem(CHATGPT_TOKENS_KEY);
    return raw ? (JSON.parse(raw) as ChatGptTokens) : null;
  } catch {
    return null;
  }
}

export function saveChatGptTokens(t: ChatGptTokens | null): void {
  if (!t) localStorage.removeItem(CHATGPT_TOKENS_KEY);
  else localStorage.setItem(CHATGPT_TOKENS_KEY, JSON.stringify(t));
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

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function signInChatGpt(): Promise<{
  ok: boolean;
  email?: string | null;
  error?: string;
}> {
  try {
    const verifier = randomBase64Url(48);
    const challenge = await sha256Base64Url(verifier);
    const state = randomBase64Url(16);

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: OPENAI_CLIENT_ID,
      redirect_uri: CHATGPT_REDIRECT_URI,
      scope: 'openid profile email offline_access',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      id_token_add_organizations: 'true',
      codex_cli_simplified_flow: 'true',
    });

    const callback = await startLoopbackOAuth({
      authUrl: `${OPENAI_AUTH_URL}?${params.toString()}`,
      port: CHATGPT_OAUTH_PORT,
      callbackPath: '/auth/callback',
    });

    if (!callback.ok || !callback.code) {
      return { ok: false, error: callback.error || 'Вход в ChatGPT отменён' };
    }

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: OPENAI_CLIENT_ID,
      code: callback.code,
      code_verifier: verifier,
      redirect_uri: CHATGPT_REDIRECT_URI,
    }).toString();

    const res = await nativeHttp({
      url: OPENAI_TOKEN_URL,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (res.status < 200 || res.status >= 300) {
      return { ok: false, error: `ChatGPT OAuth error (${res.status})` };
    }

    const json = JSON.parse(res.body) as {
      access_token: string;
      refresh_token?: string;
      id_token?: string;
      expires_in?: number;
    };

    const payload = decodeJwtPayload(json.access_token) || {};
    const idPayload = json.id_token ? decodeJwtPayload(json.id_token) || {} : {};
    const authClaim =
      (payload['https://api.openai.com/auth'] as Record<string, unknown> | undefined) || {};
    const profileClaim =
      (payload['https://api.openai.com/profile'] as Record<string, unknown> | undefined) || {};

    const email =
      (typeof idPayload.email === 'string' && idPayload.email) ||
      (typeof profileClaim.email === 'string' && profileClaim.email) ||
      null;
    const accountId =
      (typeof authClaim.chatgpt_account_id === 'string' && authClaim.chatgpt_account_id) || null;

    saveChatGptTokens({
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: Date.now() + (json.expires_in ?? 3500) * 1000,
      email,
      accountId,
    });

    return { ok: true, email };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function callLlm(
  settings: MobileSettings,
  instructions: string,
  userPrompt: string
): Promise<{ text: string; modelUsed: string }> {
  const model = settings.aiModel || 'gpt-5.4-mini';

  if (settings.aiMode === 'chatgpt-oauth') {
    const tokens = loadChatGptTokens();
    if (!tokens?.accessToken) {
      throw new Error('Подключи ChatGPT OAuth или укажи OpenAI API Key в Настройках');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    if (tokens.accountId) headers['chatgpt-account-id'] = tokens.accountId;

    const res = await nativeHttp({
      url: CODEX_RESPONSES_URL,
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        instructions,
        input: [{ role: 'user', content: [{ type: 'input_text', text: userPrompt }] }],
        stream: true,
        store: false,
      }),
    });

    if (res.status < 200 || res.status >= 300) {
      throw new Error(`ChatGPT API (${res.status}): ${res.body.slice(0, 180)}`);
    }

    // Parse SSE response
    let finalText = '';
    for (const line of res.body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const evt = JSON.parse(dataStr) as {
          type?: string;
          delta?: string;
          response?: { output_text?: string };
        };
        if (evt.type === 'response.output_text.delta' && evt.delta) {
          finalText += evt.delta;
        } else if (evt.response?.output_text && !finalText) {
          finalText = evt.response.output_text;
        }
      } catch {
        // ignore partial SSE chunks
      }
    }
    return { text: finalText.trim(), modelUsed: model };
  }

  // Standard OpenAI-compatible API Key mode
  const apiKey = settings.aiApiKey.trim();
  if (!apiKey) {
    throw new Error('Укажи API Key (OpenAI / OpenRouter) или подключи ChatGPT в Настройках');
  }
  const baseUrl = (settings.aiApiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await nativeHttp({
    url: `${baseUrl}/chat/completions`,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
    }),
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`LLM API (${res.status}): ${res.body.slice(0, 180)}`);
  }
  const json = JSON.parse(res.body) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    text: json.choices?.[0]?.message?.content?.trim() || '',
    modelUsed: model,
  };
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI вернул некорректный JSON');
  }
  return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
}

function parseHHMM(dateStr: string, hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = dateStr.split('-').map(Number);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return new Date(y, mo - 1, d, 23, 59, 59).getTime();
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return new Date(y, mo - 1, d, h, min, 0, 0).getTime();
}

export async function runAiAutoTagDay(params: {
  date: string;
  timeline: DayTimelineData;
  tags: TagDefinition[];
  rules?: TagRule[];
  allActivities?: ActivityInterval[];
  settings: MobileSettings;
  onCreateBlocks: (
    blocks: Array<Omit<ActivityInterval, 'id'>>
  ) => Promise<void>;
}): Promise<AiTagRunResult> {
  const { date, timeline, tags, rules = [], allActivities = [], settings } = params;
  if (timeline.apps.length === 0) {
    return { ok: false, date, blocksCreated: 0, modelUsed: settings.aiModel, error: 'Нет активности за этот день' };
  }

  const tagNames = tags.filter((t) => !t.isArchived).map((t) => t.name);
  const appLines = timeline.apps
    .filter((a) => a.endTs - a.startTs >= 30_000)
    .slice(0, 120)
    .map(
      (a) =>
        `${formatTime(a.startTs)}-${formatTime(a.endTs)} [${a.devicePlatform === 'windows' ? 'PC' : 'Android'}] ${a.name}${a.detail ? ` (${a.detail.slice(0, 60)})` : ''}`
    )
    .join('\n');

  const dayAppNames = timeline.topApps.map((a) => a.name);
  const corrections = getRelevantAiCorrections(dayAppNames, 15);
  const correctionsBlock =
    corrections.length > 0
      ? [
          'PAST AI MISTAKES CORRECTED BY THE USER (CRITICAL — NEVER REPEAT THESE):',
          ...corrections.map(
            (c) =>
              `- Apps [${c.apps.join(', ')}]${c.sampleTitles.length ? ` | Titles [${c.sampleTitles.slice(0, 2).join(' / ')}]` : ''} => NEVER tag as "${c.wrongTag}", ALWAYS tag as "${c.correctTag}"`
          ),
          '',
        ].join('\n')
      : '';

  const ruleLines = rules
    .filter((r) => r.enabled && (r.matchApp || r.matchTitle || r.matchUrl))
    .map((r) => {
      const conds = [
        r.matchApp && `app contains "${r.matchApp}"`,
        r.matchTitle && `title contains "${r.matchTitle}"`,
        r.matchUrl && `URL contains "${r.matchUrl}"`,
      ].filter(Boolean);
      return `- ${conds.join(' AND ')} => "${r.tagName || ''}"`;
    });

  // Historical manual tag examples from recent confirmed manual blocks
  const manualBlocks = allActivities
    .filter((a) => a.track === 'tag' && a.source !== 'ai')
    .sort((a, b) => b.startTs - a.startTs)
    .slice(0, 35);
  const exampleMap = new Map<string, Set<string>>();
  for (const mb of manualBlocks) {
    const appsInBlock = allActivities
      .filter((a) => a.track === 'app' && a.endTs > mb.startTs && a.startTs < mb.endTs)
      .map((a) => a.name);
    if (appsInBlock.length === 0) continue;
    if (!exampleMap.has(mb.name)) exampleMap.set(mb.name, new Set());
    const set = exampleMap.get(mb.name)!;
    for (const n of appsInBlock) if (set.size < 5) set.add(n);
  }
  const examplesBlock =
    exampleMap.size > 0
      ? [
          'User historical tag patterns:',
          ...Array.from(exampleMap.entries())
            .slice(0, 12)
            .map(([tag, appSet]) => `- "${tag}": typical apps [${Array.from(appSet).join(', ')}]`),
          '',
        ].join('\n')
      : '';

  const instructions = `You are ChronoLens AI Tagger. Group the user's chronological PC and Android activity into clean, non-overlapping semantic time blocks.
Strictly obey any user-defined rules and past AI corrections — NEVER repeat a mistake the user already corrected.
Return ONLY valid JSON:
{"summary":"1-2 sentence summary","blocks":[{"start":"HH:MM","end":"HH:MM","tag":"TagName","notes":"short note","confidence":0.9}]}
Prefer existing tags: ${tagNames.join(', ')}. ${settings.aiAllowNewTags ? 'You may invent a concise new tag only if none fit.' : 'Use ONLY existing tags.'}`;

  const userPrompt = [
    `Date: ${date}`,
    '',
    correctionsBlock,
    examplesBlock,
    ...(ruleLines.length > 0 ? ['User-defined exact rules (highest priority):', ...ruleLines, ''] : []),
    'Activity log:',
    appLines,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const { text, modelUsed } = await callLlm(settings, instructions, userPrompt);
    const parsed = extractJsonObject(text);
    const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
    const tagByName = new Map(tags.map((t) => [t.name.toLowerCase(), t]));

    const toCreate: Array<Omit<ActivityInterval, 'id'>> = [];
    for (const b of rawBlocks) {
      const obj = b as Record<string, unknown>;
      const startTs = typeof obj.start === 'string' ? parseHHMM(date, obj.start) : null;
      const endTs = typeof obj.end === 'string' ? parseHHMM(date, obj.end) : null;
      const tagName = typeof obj.tag === 'string' ? obj.tag.trim() : '';
      if (!startTs || !endTs || endTs <= startTs || !tagName) continue;
      const existingTag = tagByName.get(tagName.toLowerCase());
      toCreate.push({
        deviceId: settings.deviceId,
        devicePlatform: 'android',
        track: 'tag',
        startTs,
        endTs,
        name: existingTag?.name || tagName,
        detail: typeof obj.notes === 'string' ? obj.notes : null,
        processName: null,
        color: existingTag?.color || hashColor(tagName),
        tagId: existingTag?.id ?? null,
        source: 'ai',
        aiConfidence: typeof obj.confidence === 'number' ? obj.confidence : 0.85,
        isAiUnreviewed: true,
      });
    }

    if (toCreate.length > 0) {
      await params.onCreateBlocks(toCreate);
    }

    return {
      ok: true,
      date,
      blocksCreated: toCreate.length,
      modelUsed,
      summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      date,
      blocksCreated: 0,
      modelUsed: settings.aiModel,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function generatePeriodRecap(params: {
  fromDate: string;
  toDate: string;
  totalActiveHours: number;
  avgDailyHours: number;
  avgDeepWorkHours: number;
  topTags: Array<{ name: string; durationSec: number }>;
  topApps: Array<{ name: string; durationSec: number; devicePlatform?: string }>;
  settings: MobileSettings;
}): Promise<PeriodRecapResult> {
  const { fromDate, toDate, settings } = params;
  const lang = settings.recapLanguage || 'Russian';

  const digest = [
    `Period: ${fromDate} to ${toDate}`,
    `Total active: ${params.totalActiveHours}h (avg ${params.avgDailyHours}h/day, deep work ${params.avgDeepWorkHours}h/day)`,
    `Top tags: ${params.topTags.slice(0, 8).map((t) => `${t.name} (${formatDuration(t.durationSec)})`).join(', ') || 'none'}`,
    `Top apps: ${params.topApps.slice(0, 10).map((a) => `${a.name} [${a.devicePlatform || 'pc'}] (${formatDuration(a.durationSec)})`).join(', ')}`,
  ].join('\n');

  const instructions = `You are ChronoLens AI Coach. Write a crisp, insightful time recap in ${lang}.
Return ONLY valid JSON:
{"headline":"short punchy headline","overview":"2-3 sentence summary","highlights":["bullet 1","bullet 2","bullet 3"],"chapters":[{"period":"label","title":"short title","summary":"1-2 sentences"}]}`;

  try {
    const { text, modelUsed } = await callLlm(settings, instructions, digest);
    const parsed = extractJsonObject(text);
    return {
      ok: true,
      fromDate,
      toDate,
      language: lang,
      modelUsed,
      granularity: 'day',
      headline: typeof parsed.headline === 'string' ? parsed.headline : 'Итоги периода',
      overview: typeof parsed.overview === 'string' ? parsed.overview : '',
      highlights: Array.isArray(parsed.highlights)
        ? parsed.highlights.filter((x): x is string => typeof x === 'string')
        : [],
      chapters: Array.isArray(parsed.chapters)
        ? (parsed.chapters as PeriodRecapResult['chapters'])
        : [],
    };
  } catch (err) {
    return {
      ok: false,
      fromDate,
      toDate,
      language: lang,
      modelUsed: settings.aiModel,
      granularity: 'day',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
