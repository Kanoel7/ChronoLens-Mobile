import {
  ActivityInterval,
  AnalyticsSource,
  DayHourBucket,
  DaySummaryApp,
  DaySummaryTag,
  DayTimelineData,
  DeviceFilter,
  DeviceInfo,
  DevicePlatform,
  FocusTrendPoint,
  HourlyProfileSlot,
  HourlyStackSegment,
  InsightsData,
  SearchQuery,
  SearchResult,
  StatsData,
  StatsQuery,
  TagDefinition,
  TagRule,
} from '../types/chronolens';
import {
  classifyActivityFocus,
  formatDateStr,
  getDayBounds,
  hashColor,
  resolveAppBrandColor,
  shiftDateStr,
} from '../lib/format';

export function resolveDevicePlatform(
  deviceId: string,
  devices: DeviceInfo[],
  explicit?: DevicePlatform
): DevicePlatform {
  if (explicit) return explicit;
  const found = devices.find((d) => d.id === deviceId);
  if (found) return found.platform;
  if (deviceId.startsWith('android')) return 'android';
  if (deviceId.startsWith('ios')) return 'ios';
  return 'windows';
}

export function matchesDeviceFilter(
  interval: ActivityInterval,
  filter: DeviceFilter,
  devices: DeviceInfo[]
): boolean {
  if (filter === 'all') return true;
  const platform = resolveDevicePlatform(interval.deviceId, devices, interval.devicePlatform);
  if (filter === 'pc') return platform === 'windows';
  if (filter === 'android') return platform === 'android' || platform === 'ios';
  return true;
}

/**
 * Sorts stacked bar segments DESCENDING by value so the DOMINANT (longest) tag/app
 * is ALWAYS rendered at the TOP of each stacked bar (matching Desktop ChronoLens).
 */
export function isSystemNoiseApp(a: ActivityInterval): boolean {
  if (a.track !== 'app') return false;
  const hay = `${a.name} ${a.processName || ''}`.toLowerCase();
  return (
    hay.includes('launcher') ||
    hay.includes('systemui') ||
    hay.includes('miui.home')
  );
}

/**
 * Merges consecutive intervals of the same app/tag separated by <= maxGapMs so
 * fragmented micro-switches become clean readable sessions.
 */
export function mergeNearbyIntervals(
  items: ActivityInterval[],
  maxGapMs = 120_000
): ActivityInterval[] {
  if (items.length <= 1) return items;
  const sorted = [...items].sort((a, b) => a.startTs - b.startTs);
  const out: ActivityInterval[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const prev = out[out.length - 1];
    const sameEntity =
      prev.track === cur.track &&
      prev.name.toLowerCase() === cur.name.toLowerCase() &&
      prev.devicePlatform === cur.devicePlatform;

    if (sameEntity && cur.startTs - prev.endTs <= maxGapMs) {
      prev.endTs = Math.max(prev.endTs, cur.endTs);
      if (!prev.detail && cur.detail) prev.detail = cur.detail;
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/**
 * Merges overlapping [startTs, endTs] ranges so combined PC + Android active time
 * never double-counts simultaneous usage when computing union wall-clock duration.
 */
export function computeMergedDurationSec(intervals: Array<{ startTs: number; endTs: number }>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a.startTs - b.startTs);
  let totalMs = 0;
  let curStart = sorted[0].startTs;
  let curEnd = sorted[0].endTs;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startTs <= curEnd) {
      curEnd = Math.max(curEnd, sorted[i].endTs);
    } else {
      totalMs += Math.max(0, curEnd - curStart);
      curStart = sorted[i].startTs;
      curEnd = sorted[i].endTs;
    }
  }
  totalMs += Math.max(0, curEnd - curStart);
  return Math.round(totalMs / 1000);
}

function clipToRange(
  items: ActivityInterval[],
  startTs: number,
  endTs: number
): ActivityInterval[] {
  const out: ActivityInterval[] = [];
  for (const it of items) {
    if (it.endTs <= startTs || it.startTs >= endTs) continue;
    const s = Math.max(it.startTs, startTs);
    const e = Math.min(it.endTs, endTs);
    if (e > s) {
      out.push({ ...it, startTs: s, endTs: e });
    }
  }
  return out.sort((a, b) => a.startTs - b.startTs);
}

export function computeDayTimeline(
  date: string,
  allActivities: ActivityInterval[],
  tags: TagDefinition[],
  deviceFilter: DeviceFilter,
  devices: DeviceInfo[],
  hourlySource: AnalyticsSource = 'tag'
): DayTimelineData {
  const { dayStartTs, dayEndTs } = getDayBounds(date);
  const tagColorMap = new Map(tags.map((t) => [t.name, t.color]));

  const dayAll = clipToRange(allActivities, dayStartTs, dayEndTs)
    .filter((a) => !isSystemNoiseApp(a))
    .map((a) => ({
      ...a,
      color:
        a.track === 'app'
          ? resolveAppBrandColor(a.name, a.processName, a.color)
          : a.color || tagColorMap.get(a.name) || hashColor(a.name),
      devicePlatform: resolveDevicePlatform(a.deviceId, devices, a.devicePlatform),
    }));

  // PC vs Mobile active balance (same rule as totalActiveSec so single-device views match 100%)
  const pcUsage = dayAll.filter(
    (a) => a.track === 'usage' && a.name === 'Active' && a.devicePlatform === 'windows'
  );
  const pcApps = dayAll.filter((a) => a.track === 'app' && a.devicePlatform === 'windows');
  const mobUsage = dayAll.filter(
    (a) =>
      a.track === 'usage' &&
      a.name === 'Active' &&
      (a.devicePlatform === 'android' || a.devicePlatform === 'ios')
  );
  const mobApps = dayAll.filter(
    (a) => a.track === 'app' && (a.devicePlatform === 'android' || a.devicePlatform === 'ios')
  );
  const pcActiveSec = computeMergedDurationSec(pcUsage.length > 0 ? pcUsage : pcApps);
  const mobileActiveSec = computeMergedDurationSec(mobUsage.length > 0 ? mobUsage : mobApps);

  const filtered = dayAll.filter((a) => matchesDeviceFilter(a, deviceFilter, devices));
  const usage = filtered.filter((a) => a.track === 'usage');
  const apps = filtered.filter((a) => a.track === 'app');
  const documents = filtered.filter((a) => a.track === 'document');
  const tagBlocks = filtered.filter((a) => a.track === 'tag');

  // Active & Away
  const activeIntervals = usage.filter((u) => u.name === 'Active');
  const awayIntervals = usage.filter((u) => u.name === 'Away');
  const totalActiveSec =
    activeIntervals.length > 0
      ? computeMergedDurationSec(activeIntervals)
      : computeMergedDurationSec(apps);
  const totalAwaySec = computeMergedDurationSec(awayIntervals);
  const totalTaggedSec = computeMergedDurationSec(tagBlocks);

  // Context switches across app track
  let contextSwitches = 0;
  for (let i = 1; i < apps.length; i++) {
    if (apps[i].name !== apps[i - 1].name) contextSwitches++;
  }

  // Top Apps (keep device badge)
  const appMap = new Map<string, DaySummaryApp>();
  for (const a of apps) {
    const key = `${a.name}::${a.devicePlatform || 'windows'}`;
    const dur = Math.max(0, (a.endTs - a.startTs) / 1000);
    const existing = appMap.get(key);
    if (existing) {
      existing.durationSec += dur;
    } else {
      appMap.set(key, {
        name: a.name,
        processName: a.processName,
        color: a.color || hashColor(a.name),
        durationSec: dur,
        devicePlatform: a.devicePlatform,
      });
    }
  }
  const topApps = Array.from(appMap.values()).sort((a, b) => b.durationSec - a.durationSec);

  // Top Tags
  const tagMap = new Map<string, DaySummaryTag>();
  for (const t of tagBlocks) {
    const dur = Math.max(0, (t.endTs - t.startTs) / 1000);
    const existing = tagMap.get(t.name);
    if (existing) {
      existing.durationSec += dur;
      existing.blockCount += 1;
      existing.hasAiBlocks = existing.hasAiBlocks || t.isAiUnreviewed;
    } else {
      tagMap.set(t.name, {
        tagId: t.tagId,
        name: t.name,
        color: t.color || tagColorMap.get(t.name) || hashColor(t.name),
        durationSec: dur,
        blockCount: 1,
        hasAiBlocks: t.isAiUnreviewed,
      });
    }
  }
  const topTags = Array.from(tagMap.values()).sort((a, b) => b.durationSec - a.durationSec);

  // Hourly stacked buckets (dominant on top!)
  const sourceItems =
    hourlySource === 'tag' && tagBlocks.length > 0 ? tagBlocks : apps;
  const hourlyBuckets: DayHourBucket[] = [];
  for (let h = 0; h < 24; h++) {
    const hStart = dayStartTs + h * 3_600_000;
    const hEnd = hStart + 3_600_000;
    const byName = new Map<string, { color: string; minutes: number }>();
    for (const item of sourceItems) {
      if (item.endTs <= hStart || item.startTs >= hEnd) continue;
      const overlapMin = (Math.min(item.endTs, hEnd) - Math.max(item.startTs, hStart)) / 60_000;
      if (overlapMin <= 0.1) continue;
      const cur = byName.get(item.name);
      if (cur) {
        cur.minutes += overlapMin;
      } else {
        byName.set(item.name, {
          color: item.color || tagColorMap.get(item.name) || hashColor(item.name),
          minutes: overlapMin,
        });
      }
    }
    const rawSegs: HourlyStackSegment[] = Array.from(byName.entries()).map(([name, v]) => ({
      name,
      color: v.color,
      minutes: Math.round(v.minutes * 10) / 10,
    }));
    const sorted = rawSegs.sort((a, b) => b.minutes - a.minutes);
    const totalMinutes = Math.min(
      60,
      Math.round(sorted.reduce((acc, s) => acc + s.minutes, 0) * 10) / 10
    );
    hourlyBuckets.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}ч`,
      totalMinutes,
      segments: sorted,
    });
  }

  // Deep Work vs Leisure/Distraction calculation for Today
  const focusSource = tagBlocks.length > 0 ? tagBlocks : mergeNearbyIntervals(apps, 120_000);
  let deepWorkSec = 0;
  let leisureSec = 0;
  for (const item of focusSource) {
    const durSec = Math.max(0, (item.endTs - item.startTs) / 1000);
    const kind = classifyActivityFocus(item.name, item.processName, item.track);
    if (kind === 'leisure') {
      leisureSec += durSec;
    } else if (kind === 'focus' && (item.track === 'tag' ? durSec >= 15 * 60 : durSec >= 10 * 60)) {
      deepWorkSec += durSec;
    }
  }
  const denomSec = Math.max(totalActiveSec, deepWorkSec + leisureSec, 1);
  const deepWorkPct = totalActiveSec > 0 ? Math.min(100, Math.round((deepWorkSec / denomSec) * 100)) : 0;
  const leisurePct =
    totalActiveSec > 0
      ? Math.min(100 - deepWorkPct, Math.round((leisureSec / denomSec) * 100))
      : 0;

  return {
    date,
    dayStartTs,
    dayEndTs,
    usage,
    apps,
    documents,
    tags: tagBlocks,
    totalActiveSec,
    totalAwaySec,
    totalTaggedSec,
    deepWorkSec: Math.round(deepWorkSec),
    deepWorkPct,
    leisureSec: Math.round(leisureSec),
    leisurePct,
    pcActiveSec,
    mobileActiveSec,
    contextSwitches,
    topApps,
    topTags,
    hourlyBuckets,
  };
}

function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeStatistics(
  query: StatsQuery,
  allActivities: ActivityInterval[],
  tags: TagDefinition[],
  deviceFilter: DeviceFilter,
  devices: DeviceInfo[]
): StatsData {
  const { dayStartTs: rangeStart } = getDayBounds(query.fromDate);
  const { dayEndTs: rangeEnd } = getDayBounds(query.toDate);
  const tagColorMap = new Map(tags.map((t) => [t.name, t.color]));

  // Build ordered bucket keys
  const buckets: string[] = [];
  const bucketLabels: string[] = [];
  const bucketIndex = new Map<string, number>();

  let cur = query.fromDate;
  let guard = 0;
  while (cur <= query.toDate && guard < 1500) {
    guard++;
    let key = cur;
    let label = cur.slice(5);
    if (query.groupBy === 'day') {
      const [y, m, d] = cur.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      label =
        query.toDate === shiftDateStr(query.fromDate, 6)
          ? dt.toLocaleDateString('ru-RU', { weekday: 'short' })
          : `${d}.${String(m).padStart(2, '0')}`;
    } else if (query.groupBy === 'week') {
      key = getIsoWeekKey(cur);
      label = `W${key.slice(-2)}`;
    } else {
      key = cur.slice(0, 7);
      const [y, m] = key.split('-').map(Number);
      label = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', { month: 'short' });
    }
    if (!bucketIndex.has(key)) {
      bucketIndex.set(key, buckets.length);
      buckets.push(key);
      bucketLabels.push(label);
    }
    cur = shiftDateStr(cur, 1);
  }

  const track = query.source === 'app' ? 'app' : 'tag';
  const relevant = clipToRange(
    allActivities.filter(
      (a) => a.track === track && matchesDeviceFilter(a, deviceFilter, devices)
    ),
    rangeStart,
    rangeEnd
  );

  // Fallback to apps if user selected 'tag' but has 0 tag blocks in range
  const effectiveSource: AnalyticsSource =
    relevant.length > 0 || track === 'app' ? query.source : 'app';
  const effectiveItems = (
    relevant.length > 0 || track === 'app'
      ? relevant
      : clipToRange(
          allActivities.filter(
            (a) =>
              a.track === 'app' &&
              !isSystemNoiseApp(a) &&
              matchesDeviceFilter(a, deviceFilter, devices)
          ),
          rangeStart,
          rangeEnd
        )
  ).map((a) => ({
    ...a,
    color:
      a.track === 'app'
        ? resolveAppBrandColor(a.name, a.processName, a.color)
        : a.color || tagColorMap.get(a.name) || hashColor(a.name),
  }));

  const seriesMap = new Map<string, { color: string; values: number[]; total: number }>();

  for (const it of effectiveItems) {
    // Split across local day boundaries
    let cursor = it.startTs;
    while (cursor < it.endTs) {
      const dStr = formatDateStr(new Date(cursor));
      const { dayEndTs } = getDayBounds(dStr);
      const segEnd = Math.min(it.endTs, dayEndTs);
      const hours = (segEnd - cursor) / 3_600_000;

      const key =
        query.groupBy === 'day'
          ? dStr
          : query.groupBy === 'week'
            ? getIsoWeekKey(dStr)
            : dStr.slice(0, 7);
      const idx = bucketIndex.get(key);
      if (idx !== undefined && hours > 0) {
        let entry = seriesMap.get(it.name);
        if (!entry) {
          entry = {
            color: it.color || tagColorMap.get(it.name) || hashColor(it.name),
            values: new Array(buckets.length).fill(0),
            total: 0,
          };
          seriesMap.set(it.name, entry);
        }
        entry.values[idx] += hours;
        entry.total += hours;
      }
      cursor = segEnd;
    }
  }

  const series = Array.from(seriesMap.entries())
    .map(([tagName, v]) => ({
      tagName,
      color: v.color,
      totalHours: Math.round(v.total * 100) / 100,
      values: v.values.map((h) => Math.round(h * 100) / 100),
    }))
    .sort((a, b) => b.totalHours - a.totalHours);

  const totalTaggedHours =
    Math.round(series.reduce((acc, s) => acc + s.totalHours, 0) * 100) / 100;

  return {
    fromDate: query.fromDate,
    toDate: query.toDate,
    groupBy: query.groupBy,
    effectiveSource,
    buckets,
    bucketLabels,
    totalTaggedHours,
    series,
  };
}

export function computeInsights(
  rangeDays: number,
  source: AnalyticsSource,
  allActivities: ActivityInterval[],
  tags: TagDefinition[],
  deviceFilter: DeviceFilter,
  devices: DeviceInfo[]
): InsightsData {
  const toDate = formatDateStr(new Date());
  const fromDate = shiftDateStr(toDate, -(rangeDays - 1));
  const { dayStartTs: rangeStart } = getDayBounds(fromDate);
  const { dayEndTs: rangeEnd } = getDayBounds(toDate);
  const tagColorMap = new Map(tags.map((t) => [t.name, t.color]));

  const filtered = clipToRange(
    allActivities.filter(
      (a) => !isSystemNoiseApp(a) && matchesDeviceFilter(a, deviceFilter, devices)
    ),
    rangeStart,
    rangeEnd
  ).map((a) => ({
    ...a,
    color:
      a.track === 'app'
        ? resolveAppBrandColor(a.name, a.processName, a.color)
        : a.color || tagColorMap.get(a.name) || hashColor(a.name),
  }));

  const apps = filtered.filter((a) => a.track === 'app');
  const tagBlocks = filtered.filter((a) => a.track === 'tag');
  const effectiveSource: AnalyticsSource =
    source === 'tag' && tagBlocks.length > 0 ? 'tag' : 'app';
  const profileItems = effectiveSource === 'tag' ? tagBlocks : apps;

  // Group days with actual activity
  const activeDaysSet = new Set<string>();
  const dayActiveMs = new Map<string, number>();
  const dayTaggedMs = new Map<string, number>();
  const dayDeepMs = new Map<string, number>();
  const daySwitches = new Map<string, number>();

  // Deep Work = continuous focused (non-leisure) sessions >= 20 min (or productive tag blocks >= 20 min)
  const mergedAppsForFocus = mergeNearbyIntervals(apps, 120_000);
  if (effectiveSource === 'app') {
    for (const a of mergedAppsForFocus) {
      const dur = Math.max(0, a.endTs - a.startTs);
      const kind = classifyActivityFocus(a.name, a.processName, 'app');
      if (kind === 'focus' && dur >= 15 * 60_000) {
        const dStr = formatDateStr(new Date(a.startTs));
        dayDeepMs.set(dStr, (dayDeepMs.get(dStr) || 0) + dur);
      }
    }
  }

  let prevAppName = '';
  let prevAppDay = '';
  for (const a of apps) {
    const dStr = formatDateStr(new Date(a.startTs));
    activeDaysSet.add(dStr);
    const dur = Math.max(0, a.endTs - a.startTs);
    dayActiveMs.set(dStr, (dayActiveMs.get(dStr) || 0) + dur);
    if (dStr === prevAppDay && a.name !== prevAppName) {
      daySwitches.set(dStr, (daySwitches.get(dStr) || 0) + 1);
    }
    prevAppName = a.name;
    prevAppDay = dStr;
  }

  for (const t of tagBlocks) {
    const dStr = formatDateStr(new Date(t.startTs));
    activeDaysSet.add(dStr);
    const dur = Math.max(0, t.endTs - t.startTs);
    dayTaggedMs.set(dStr, (dayTaggedMs.get(dStr) || 0) + dur);
    const kind = classifyActivityFocus(t.name, null, 'tag');
    if (kind === 'focus' && dur >= 20 * 60_000) {
      dayDeepMs.set(dStr, (dayDeepMs.get(dStr) || 0) + dur);
    }
  }

  const activeDayCount = Math.max(1, activeDaysSet.size);

  // Hourly profile across active days
  const hourMaps: Array<Map<string, { color: string; ms: number }>> = Array.from(
    { length: 24 },
    () => new Map()
  );

  for (const it of profileItems) {
    let cursor = it.startTs;
    while (cursor < it.endTs) {
      const d = new Date(cursor);
      const h = d.getHours();
      const nextH = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1).getTime();
      const segEnd = Math.min(it.endTs, nextH > cursor ? nextH : cursor + 3_600_000);
      const dur = segEnd - cursor;
      const map = hourMaps[h];
      const existing = map.get(it.name);
      if (existing) {
        existing.ms += dur;
      } else {
        map.set(it.name, {
          color: it.color || tagColorMap.get(it.name) || hashColor(it.name),
          ms: dur,
        });
      }
      cursor = segEnd;
    }
  }

  let peakFocusHour: number | null = null;
  let maxHourAvg = 0;

  const hourlyProfile: HourlyProfileSlot[] = hourMaps.map((map, hour) => {
    const entries = Array.from(map.entries())
      .map(([tagName, v]) => ({
        tagName,
        color: v.color,
        avgMinutes: Math.round((v.ms / 60_000 / activeDayCount) * 10) / 10,
      }))
      .filter((e) => e.avgMinutes > 0.2)
      .sort((a, b) => b.avgMinutes - a.avgMinutes); // index 0 = DOMINANT (top of stacked bar!)

    const totalAvg = Math.min(
      60,
      Math.round(entries.reduce((acc, e) => acc + e.avgMinutes, 0) * 10) / 10
    );

    if (totalAvg > maxHourAvg) {
      maxHourAvg = totalAvg;
      peakFocusHour = hour;
    }

    const breakdown = entries.map((e) => ({
      tagName: e.tagName,
      color: e.color,
      avgMinutes: e.avgMinutes,
      share: totalAvg > 0 ? e.avgMinutes / totalAvg : 0,
    }));

    return {
      hour,
      dominantTag: breakdown[0]?.tagName ?? null,
      dominantColor: breakdown[0]?.color ?? null,
      dominantShare: breakdown[0]?.share ?? 0,
      avgActiveMinutes: totalAvg,
      breakdown,
    };
  });

  // Distribution & Top Apps
  const distMap = new Map<string, DaySummaryTag>();
  for (const it of profileItems) {
    const dur = Math.max(0, (it.endTs - it.startTs) / 1000);
    const cur = distMap.get(it.name);
    if (cur) {
      cur.durationSec += dur;
      cur.blockCount += 1;
    } else {
      distMap.set(it.name, {
        tagId: it.tagId,
        name: it.name,
        color: it.color || tagColorMap.get(it.name) || hashColor(it.name),
        durationSec: dur,
        blockCount: 1,
        hasAiBlocks: it.isAiUnreviewed,
      });
    }
  }
  const tagDistribution = Array.from(distMap.values()).sort(
    (a, b) => b.durationSec - a.durationSec
  );

  const appMap = new Map<string, DaySummaryApp>();
  for (const a of apps) {
    const dur = Math.max(0, (a.endTs - a.startTs) / 1000);
    const cur = appMap.get(a.name);
    if (cur) {
      cur.durationSec += dur;
    } else {
      appMap.set(a.name, {
        name: a.name,
        processName: a.processName,
        color: a.color || hashColor(a.name),
        durationSec: dur,
        devicePlatform: resolveDevicePlatform(a.deviceId, devices, a.devicePlatform),
      });
    }
  }
  const topApps = Array.from(appMap.values()).sort((a, b) => b.durationSec - a.durationSec);

  const totalActiveMs = Array.from(dayActiveMs.values()).reduce((a, b) => a + b, 0);
  const totalDeepMs = Array.from(dayDeepMs.values()).reduce((a, b) => a + b, 0);
  const totalSwitches = Array.from(daySwitches.values()).reduce((a, b) => a + b, 0);

  const totalActiveHours = Math.round((totalActiveMs / 3_600_000) * 10) / 10;
  const avgDailyActiveHours = Math.round((totalActiveHours / activeDayCount) * 10) / 10;
  const avgDeepWorkHours = Math.round((totalDeepMs / 3_600_000 / activeDayCount) * 10) / 10;
  const avgDeepWorkPct =
    totalActiveMs > 0 ? Math.min(100, Math.round((totalDeepMs / totalActiveMs) * 100)) : 0;
  const avgSwitchesPerHour =
    totalActiveHours > 0 ? Math.round((totalSwitches / totalActiveHours) * 10) / 10 : 0;

  const dailyTrends: FocusTrendPoint[] = Array.from(activeDaysSet)
    .sort()
    .map((d) => ({
      date: d,
      activeHours: Math.round(((dayActiveMs.get(d) || 0) / 3_600_000) * 10) / 10,
      taggedHours: Math.round(((dayTaggedMs.get(d) || 0) / 3_600_000) * 10) / 10,
      deepWorkHours: Math.round(((dayDeepMs.get(d) || 0) / 3_600_000) * 10) / 10,
      switchesPerHour:
        (dayActiveMs.get(d) || 0) > 0
          ? Math.round(
              ((daySwitches.get(d) || 0) / ((dayActiveMs.get(d) || 1) / 3_600_000)) * 10
            ) / 10
          : 0,
      topTag: null,
      topTagColor: null,
    }));

  return {
    rangeDays,
    source,
    effectiveSource,
    fromDate,
    toDate,
    totalActiveHours,
    avgDailyActiveHours,
    avgDeepWorkHours,
    avgDeepWorkPct,
    avgSwitchesPerHour,
    peakFocusHour,
    hourlyProfile,
    dailyTrends,
    tagDistribution,
    topApps,
  };
}

export function searchActivities(
  query: SearchQuery,
  allActivities: ActivityInterval[],
  deviceFilter: DeviceFilter,
  devices: DeviceInfo[]
): SearchResult {
  const q = query.query.trim().toLowerCase();
  const trackSet = new Set(query.tracks);
  const fromTs = query.fromDate ? getDayBounds(query.fromDate).dayStartTs : -Infinity;
  const toTs = query.toDate ? getDayBounds(query.toDate).dayEndTs : Infinity;

  const matched = allActivities
    .filter((a) => {
      if (!trackSet.has(a.track)) return false;
      if (!matchesDeviceFilter(a, deviceFilter, devices)) return false;
      if (a.endTs <= fromTs || a.startTs >= toTs) return false;
      if (query.tagId && a.tagId !== query.tagId) return false;
      if (!q) return true;
      const hay = `${a.name} ${a.detail || ''} ${a.processName || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => b.startTs - a.startTs);

  const totalDurationSec = matched.reduce(
    (acc, a) => acc + Math.max(0, (a.endTs - a.startTs) / 1000),
    0
  );

  const limit = query.limit ?? 150;
  return {
    items: matched.slice(0, limit).map((a) => ({
      ...a,
      devicePlatform: resolveDevicePlatform(a.deviceId, devices, a.devicePlatform),
    })),
    total: matched.length,
    totalDurationSec: Math.round(totalDurationSec),
  };
}

export function matchRuleForApp(
  app: ActivityInterval,
  rules: TagRule[]
): TagRule | null {
  const sorted = [...rules]
    .filter((r) => r.enabled)
    .sort((a, b) => b.priority - a.priority);

  const nameLower = app.name.toLowerCase();
  const procLower = (app.processName || '').toLowerCase();
  const detailLower = (app.detail || '').toLowerCase();

  for (const r of sorted) {
    if (r.matchApp) {
      const m = r.matchApp.toLowerCase();
      if (!nameLower.includes(m) && !procLower.includes(m)) continue;
    }
    if (r.matchTitle) {
      if (!detailLower.includes(r.matchTitle.toLowerCase())) continue;
    }
    if (r.matchUrl) {
      if (!detailLower.includes(r.matchUrl.toLowerCase())) continue;
    }
    if (r.matchApp || r.matchTitle || r.matchUrl) {
      return r;
    }
  }
  return null;
}
