export type TimelineTrack = 'tag' | 'usage' | 'app' | 'document';
export type DevicePlatform = 'windows' | 'android' | 'ios' | 'other';
export type DeviceFilter = 'all' | 'pc' | 'android';
export type AnalyticsSource = 'tag' | 'app';
export type StatsGroupBy = 'day' | 'week' | 'month';
export type MobileTab = 'today' | 'timeline' | 'stats' | 'insights' | 'sync';

export interface DeviceInfo {
  id: string;
  name: string;
  platform: DevicePlatform;
  lastSyncAt: string | null;
}

export interface TagDefinition {
  id: number;
  name: string;
  color: string;
  parentId: number | null;
  isArchived: boolean;
  createdAt: string;
}

export interface ActivityInterval {
  id: number;
  deviceId: string;
  devicePlatform?: DevicePlatform;
  track: TimelineTrack;
  startTs: number;
  endTs: number;
  name: string;
  detail: string | null;
  processName: string | null;
  color: string | null;
  tagId: number | null;
  source: 'tracker' | 'manictime' | 'manual' | 'ai' | 'rule';
  aiConfidence: number | null;
  isAiUnreviewed: boolean;
}

export interface DaySummaryApp {
  name: string;
  processName: string | null;
  color: string;
  durationSec: number;
  devicePlatform?: DevicePlatform;
}

export interface DaySummaryTag {
  tagId: number | null;
  name: string;
  color: string;
  durationSec: number;
  blockCount: number;
  hasAiBlocks: boolean;
}

export interface HourlyStackSegment {
  name: string;
  color: string;
  minutes: number;
}

export interface DayHourBucket {
  hour: number; // 0..23
  label: string;
  totalMinutes: number;
  segments: HourlyStackSegment[]; // sorted descending: index 0 is dominant (top of bar)
}

export interface DayTimelineData {
  date: string;
  dayStartTs: number;
  dayEndTs: number;
  usage: ActivityInterval[];
  apps: ActivityInterval[];
  documents: ActivityInterval[];
  tags: ActivityInterval[];
  totalActiveSec: number;
  totalAwaySec: number;
  totalTaggedSec: number;
  deepWorkSec: number;
  deepWorkPct: number;
  leisureSec: number;
  leisurePct: number;
  pcActiveSec: number;
  mobileActiveSec: number;
  contextSwitches: number;
  topApps: DaySummaryApp[];
  topTags: DaySummaryTag[];
  hourlyBuckets: DayHourBucket[];
}

export interface HourlyTagBreakdown {
  tagName: string;
  color: string;
  avgMinutes: number;
  share: number;
}

export interface HourlyProfileSlot {
  hour: number;
  dominantTag: string | null;
  dominantColor: string | null;
  dominantShare: number;
  avgActiveMinutes: number;
  breakdown: HourlyTagBreakdown[]; // sorted descending: index 0 is dominant (top of bar)
}

export interface FocusTrendPoint {
  date: string;
  activeHours: number;
  taggedHours: number;
  deepWorkHours: number;
  switchesPerHour: number;
  topTag: string | null;
  topTagColor: string | null;
}

export interface InsightsData {
  rangeDays: number;
  source: AnalyticsSource;
  fromDate: string;
  toDate: string;
  totalActiveHours: number;
  avgDailyActiveHours: number;
  avgDeepWorkHours: number;
  avgDeepWorkPct: number;
  avgSwitchesPerHour: number;
  peakFocusHour: number | null;
  hourlyProfile: HourlyProfileSlot[];
  dailyTrends: FocusTrendPoint[];
  tagDistribution: DaySummaryTag[];
  topApps: DaySummaryApp[];
}

export interface StatsQuery {
  fromDate: string;
  toDate: string;
  groupBy: StatsGroupBy;
  source: AnalyticsSource;
}

export interface StatsTagSeries {
  tagName: string;
  color: string;
  totalHours: number;
  values: number[];
}

export interface StatsData {
  fromDate: string;
  toDate: string;
  groupBy: StatsGroupBy;
  buckets: string[];
  bucketLabels: string[];
  totalTaggedHours: number;
  series: StatsTagSeries[];
}

export interface TagRule {
  id: number;
  name: string;
  tagId: number;
  tagName?: string;
  tagColor?: string;
  matchApp: string | null;
  matchTitle: string | null;
  matchUrl: string | null;
  priority: number;
  enabled: boolean;
}

export interface SearchQuery {
  query: string;
  tracks: TimelineTrack[];
  fromDate?: string;
  toDate?: string;
  tagId?: number | null;
  limit?: number;
}

export interface SearchResult {
  items: ActivityInterval[];
  total: number;
  totalDurationSec: number;
}

export interface AiTagRunResult {
  ok: boolean;
  date: string;
  blocksCreated: number;
  modelUsed: string;
  summary?: string;
  error?: string;
}

export interface PeriodRecapChapter {
  period: string;
  title: string;
  summary: string;
}

export interface PeriodRecapResult {
  ok: boolean;
  fromDate: string;
  toDate: string;
  language: string;
  modelUsed: string;
  granularity: 'day' | 'week' | 'month' | 'quarter';
  headline?: string;
  overview?: string;
  chapters?: PeriodRecapChapter[];
  highlights?: string[];
  error?: string;
}

export interface UsagePermissionStatus {
  granted: boolean;
  batteryOptimizationIgnored: boolean;
  platform: 'android' | 'web';
  deviceModel: string;
  sdkInt: number;
}

export interface GoogleDriveStatus {
  connected: boolean;
  email: string | null;
  clientId: string;
  folderId: string | null;
  lastSyncAt: string | null;
  wifiOnly: boolean;
  autoSyncEnabled: boolean;
  lastError: string | null;
}

export interface LanSyncConfig {
  enabled: boolean;
  hostUrl: string; // e.g. http://192.168.1.42:43821
  pairToken: string;
  pcName: string | null;
  lastSyncAt: string | null;
}

export interface MobileSettings {
  deviceId: string;
  deviceName: string;
  aiMode: 'chatgpt-oauth' | 'api-key';
  aiApiKey: string;
  aiApiBaseUrl: string;
  aiModel: string;
  recapLanguage: string;
  aiAllowNewTags: boolean;
  chatGptConnected: boolean;
  chatGptEmail: string | null;
  ignoreSystemUi: boolean;
  minIntervalSec: number;
  googleDrive: GoogleDriveStatus;
  lanSync: LanSyncConfig;
}

// ---- Conflict-free ChronoLensSync v1 protocol (shared with Desktop) ----

export interface SyncActivityRecord {
  track: TimelineTrack;
  startTs: number;
  endTs: number;
  name: string;
  detail: string | null;
  processName: string | null;
  color: string | null;
  tagName: string | null;
  source: 'tracker' | 'manictime' | 'manual' | 'ai' | 'rule';
  aiConfidence: number | null;
  isAiUnreviewed: boolean;
}

export interface DeviceDayBundle {
  version: 1;
  deviceId: string;
  deviceName: string;
  platform: DevicePlatform;
  date: string; // YYYY-MM-DD
  exportedAt: string;
  activities: SyncActivityRecord[];
}

export interface SyncTagRecord {
  name: string;
  color: string;
  isArchived: boolean;
}

export interface SyncRuleRecord {
  name: string;
  tagName: string;
  matchApp: string | null;
  matchTitle: string | null;
  matchUrl: string | null;
  priority: number;
  enabled: boolean;
}

export interface AiCorrectionRecord {
  wrongTag: string;
  correctTag: string;
  apps: string[];
  sampleTitles: string[];
  notes?: string | null;
  createdAt?: string;
}

export interface TagsRulesBundle {
  version: 1;
  updatedAt: string;
  tags: SyncTagRecord[];
  rules: SyncRuleRecord[];
  corrections?: AiCorrectionRecord[];
}

export interface SyncResult {
  ok: boolean;
  uploadedDays: number;
  downloadedDays: number;
  importedIntervals: number;
  devicesFound: number;
  syncedAt: string;
  error?: string;
}
