import { describe, expect, it } from 'vitest';
import {
  computeDayTimeline,
  computeInsights,
  computeMergedDurationSec,
  computeStatistics,
  isSystemNoiseApp,
  matchRuleForApp,
  mergeNearbyIntervals,
  searchActivities,
} from '../src/services/analyticsEngine';
import {
  archiveBundleFilename,
  buildDeviceDayBundle,
  buildDeviceYearlyArchives,
  dayBundleFilename,
  getActiveDatesForDevice,
  mergeArchiveBundleInMemory,
  mergeDayBundleInMemory,
  parseArchiveBundleFilename,
  parseDayBundleFilename,
} from '../src/services/syncProtocol';
import { parseGoogleCredentialsJson } from '../src/services/googleDriveSync';
import { createSyntheticDemoData } from '../src/services/nativeBridge';
import { compareSemver } from '../src/services/updateService';
import { formatDateStr, resolveAppBrandColor, shiftDateStr } from '../src/lib/format';

describe('ChronoLens Mobile Analytics & Sync Engine', () => {
  const demo = createSyntheticDemoData('android-test01');
  const today = formatDateStr(new Date());

  it('computes merged union duration without double-counting simultaneous PC + Android activity', () => {
    const t0 = 1_700_000_000_000;
    const sec = computeMergedDurationSec([
      { startTs: t0, endTs: t0 + 3600_000 }, // 60 min on PC
      { startTs: t0 + 1800_000, endTs: t0 + 4200_000 }, // overlapping 40 min on Android (only +10 min union)
    ]);
    expect(sec).toBe(4200); // 70 min total, not 100 min!
  });

  it('filters Today timeline accurately by All, PC, and Android and sorts hourly bars dominant-on-top', () => {
    const allDay = computeDayTimeline(today, demo.activities, demo.tags, 'all', demo.devices, 'tag');
    const pcDay = computeDayTimeline(today, demo.activities, demo.tags, 'pc', demo.devices, 'tag');
    const mobDay = computeDayTimeline(today, demo.activities, demo.tags, 'android', demo.devices, 'tag');

    expect(allDay.totalActiveSec).toBeGreaterThan(pcDay.totalActiveSec);
    expect(pcDay.totalActiveSec).toBeGreaterThan(0);
    expect(mobDay.totalActiveSec).toBeGreaterThan(0);
    expect(allDay.pcActiveSec).toBe(pcDay.totalActiveSec);
    expect(allDay.mobileActiveSec).toBe(mobDay.totalActiveSec);

    // Every hourly bucket's segments MUST be sorted descending (dominant on top!)
    for (const bucket of allDay.hourlyBuckets) {
      for (let i = 1; i < bucket.segments.length; i++) {
        expect(bucket.segments[i - 1].minutes).toBeGreaterThanOrEqual(bucket.segments[i].minutes);
      }
    }
  });

  it('computes desktop-parity Statistics across 7d/30d for both Tags and Apps', () => {
    const fromDate = shiftDateStr(today, -6);
    const tagStats = computeStatistics(
      { fromDate, toDate: today, groupBy: 'day', source: 'tag' },
      demo.activities,
      demo.tags,
      'all',
      demo.devices
    );
    const appStats = computeStatistics(
      { fromDate, toDate: today, groupBy: 'day', source: 'app' },
      demo.activities,
      demo.tags,
      'android',
      demo.devices
    );

    expect(tagStats.buckets.length).toBe(7);
    expect(tagStats.series.length).toBeGreaterThan(2);
    expect(appStats.series.some((s) => s.tagName === 'Telegram')).toBe(true);
    expect(appStats.series.some((s) => s.tagName === 'VS Code')).toBe(false);
  });

  it('computes Insights with selectable period averages and dominant-on-top 24h profile', () => {
    const ins = computeInsights(30, 'tag', demo.activities, demo.tags, 'all', demo.devices);
    expect(ins.avgDailyActiveHours).toBeGreaterThan(4);
    expect(ins.avgDeepWorkHours).toBeGreaterThan(2);
    expect(ins.peakFocusHour).not.toBeNull();
    expect(ins.hourlyProfile).toHaveLength(24);

    for (const slot of ins.hourlyProfile) {
      if (slot.breakdown.length > 0) {
        expect(slot.dominantTag).toBe(slot.breakdown[0].tagName);
      }
      for (let i = 1; i < slot.breakdown.length; i++) {
        expect(slot.breakdown[i - 1].avgMinutes).toBeGreaterThanOrEqual(
          slot.breakdown[i].avgMinutes
        );
      }
    }
  });

  it('exports & merges DeviceDayBundle idempotently without duplicating or touching other devices', () => {
    const filename = dayBundleFilename('pc-local', today);
    expect(parseDayBundleFilename(filename)).toEqual({ deviceId: 'pc-local', date: today });

    const pcBundle = buildDeviceDayBundle(
      'pc-local',
      'Windows PC',
      'windows',
      today,
      demo.activities,
      demo.tags
    );
    expect(pcBundle.activities.length).toBeGreaterThan(0);

    // Import into Android-only activity list twice -> count must remain identical!
    const androidOnly = demo.activities.filter((a) => a.deviceId === 'android-test01');
    const first = mergeDayBundleInMemory(androidOnly, pcBundle, demo.tags);
    const second = mergeDayBundleInMemory(first.merged, pcBundle, demo.tags);

    expect(first.merged.length).toBe(androidOnly.length + pcBundle.activities.length);
    expect(second.merged.length).toBe(first.merged.length);
  });

  it('parses Google Cloud OAuth credentials JSON and matches Cyrillic/Latin search + auto-tag rules', () => {
    const parsed = parseGoogleCredentialsJson(
      JSON.stringify({
        installed: {
          client_id: '123456-abc.apps.googleusercontent.com',
          client_secret: 'GOCSPX-test-secret',
        },
      })
    );
    expect(parsed?.clientId).toBe('123456-abc.apps.googleusercontent.com');
    expect(parsed?.clientSecret).toBe('GOCSPX-test-secret');

    const searchRes = searchActivities(
      { query: 'обед', tracks: ['tag'] },
      demo.activities,
      'all',
      demo.devices
    );
    expect(searchRes.total).toBeGreaterThan(0);

    const tgApp = demo.activities.find((a) => a.track === 'app' && a.name === 'Telegram')!;
    const rule = matchRuleForApp(tgApp, demo.rules);
    expect(rule?.tagName).toBe('Communication');
  });

  it('compares semantic versions accurately for GitHub Releases auto-updater', () => {
    expect(compareSemver('1.0.3', '1.0.2')).toBe(1);
    expect(compareSemver('v1.2.0', '1.0.9')).toBe(1);
    expect(compareSemver('1.0.2', 'v1.0.2')).toBe(0);
    expect(compareSemver('1.0.0', '1.0.2')).toBe(-1);
  });

  it('filters POCO/Android launcher noise and merges fragmented same-app micro-intervals', () => {
    const t0 = 1_700_000_000_000;
    expect(
      isSystemNoiseApp({
        id: 1,
        deviceId: 'android-1',
        devicePlatform: 'android',
        track: 'app',
        startTs: t0,
        endTs: t0 + 10_000,
        name: 'POCO Launcher',
        detail: null,
        processName: 'com.mi.android.globallauncher',
        color: null,
        tagId: null,
        source: 'tracker',
        aiConfidence: null,
        isAiUnreviewed: false,
      })
    ).toBe(true);

    const merged = mergeNearbyIntervals(
      [
        {
          id: 1,
          deviceId: 'android-1',
          devicePlatform: 'android',
          track: 'app',
          startTs: t0,
          endTs: t0 + 30_000,
          name: 'YouTube',
          detail: null,
          processName: 'com.google.android.youtube',
          color: '#fbbf24',
          tagId: null,
          source: 'tracker',
          aiConfidence: null,
          isAiUnreviewed: false,
        },
        {
          id: 2,
          deviceId: 'android-1',
          devicePlatform: 'android',
          track: 'app',
          startTs: t0 + 50_000, // 20s gap -> should merge!
          endTs: t0 + 120_000,
          name: 'YouTube',
          detail: null,
          processName: 'com.google.android.youtube',
          color: '#fbbf24',
          tagId: null,
          source: 'tracker',
          aiConfidence: null,
          isAiUnreviewed: false,
        },
      ],
      120_000
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].endTs - merged[0].startTs).toBe(120_000);
  });

  it('assigns iconic brand colors (YouTube red, Telegram blue, Maps green) and computes Deep Work vs Leisure %', () => {
    expect(resolveAppBrandColor('YouTube', 'com.google.android.youtube', '#fbbf24')).toBe('#ef4444');
    expect(resolveAppBrandColor('Telegram', 'org.telegram.messenger', '#fbbf24')).toBe('#38bdf8');
    expect(resolveAppBrandColor('Карты', 'com.google.android.apps.maps', '#c084fc')).toBe('#22c55e');

    const allDay = computeDayTimeline(today, demo.activities, demo.tags, 'all', demo.devices, 'tag');
    expect(allDay.deepWorkPct).toBeGreaterThan(30);
    expect(allDay.leisurePct).toBeGreaterThan(15);
    expect(allDay.deepWorkPct + allDay.leisurePct).toBeLessThanOrEqual(100);

    const ins = computeInsights(30, 'tag', demo.activities, demo.tags, 'all', demo.devices);
    expect(ins.avgDeepWorkPct).toBeGreaterThan(30);
    expect(ins.avgDeepWorkPct).toBeLessThanOrEqual(100);
  });

  it('orders active sync dates newest-first and round-trips multi-year PC archives idempotently', () => {
    const dates = getActiveDatesForDevice(demo.activities, 'android-test01', 30);
    expect(dates.length).toBe(14);
    expect(dates[0]).toBe(today); // MUST be newest first!
    expect(dates[0] > dates[dates.length - 1]).toBe(true);

    const archName = archiveBundleFilename('pc-local', '2024');
    expect(parseArchiveBundleFilename(archName)).toEqual({ deviceId: 'pc-local', year: '2024' });

    const y2024Start = new Date(2024, 5, 10, 14, 0, 0, 0).getTime();
    const y2024From = new Date(2024, 0, 1, 0, 0, 0, 0).getTime();
    const y2024To = new Date(2025, 0, 1, 0, 0, 0, 0).getTime();
    const pcArchive = {
      version: 2 as const,
      kind: 'archive' as const,
      deviceId: 'pc-local',
      deviceName: 'Windows PC',
      platform: 'windows' as const,
      year: '2024',
      fromDate: '2024-01-01',
      toDate: '2024-12-31',
      fromTs: y2024From,
      toTs: y2024To,
      exportedAt: new Date().toISOString(),
      rows: [
        [1, y2024Start, y2024Start + 3_600_000, 'Blender', '#fb923c', null, 0] as [
          number,
          number,
          number,
          string,
          string | null,
          string | null,
          number
        ],
        [2, y2024Start, y2024Start + 3_600_000, 'Unreal Engine 5', '#60a5fa', 'Unreal Engine 5', 2] as [
          number,
          number,
          number,
          string,
          string | null,
          string | null,
          number
        ],
      ],
    };

    // Importing twice must remain 100% idempotent and preserve existing recent days
    const r1 = mergeArchiveBundleInMemory(demo.activities, pcArchive, demo.tags);
    const r2 = mergeArchiveBundleInMemory(r1.merged, pcArchive, demo.tags);
    expect(r1.importedCount).toBe(2);
    expect(r2.merged.length).toBe(r1.merged.length);

    // Multi-year statistics must include the imported 2024 PC archive!
    const stats = computeStatistics(
      { fromDate: '2024-01-01', toDate: today, groupBy: 'month', source: 'app' },
      r2.merged,
      demo.tags,
      'pc',
      demo.devices
    );
    expect(stats.series.some((s) => s.tagName === 'Blender')).toBe(true);

    // Building yearly archives from activities strictly before cutoffDate works for Android too
    const cutoff = shiftDateStr(today, -29);
    const olderAndroid = [
      ...demo.activities,
      {
        id: 999999,
        deviceId: 'android-test01',
        devicePlatform: 'android' as const,
        track: 'app' as const,
        startTs: y2024Start,
        endTs: y2024Start + 1800_000,
        name: 'Telegram',
        detail: null,
        processName: 'org.telegram.messenger',
        color: '#38bdf8',
        tagId: null,
        source: 'tracker' as const,
        aiConfidence: null,
        isAiUnreviewed: false,
      },
    ];
    const builtArchives = buildDeviceYearlyArchives(
      'android-test01',
      'Android Phone',
      'android',
      cutoff,
      olderAndroid,
      demo.tags
    );
    expect(builtArchives).toHaveLength(1);
    expect(builtArchives[0].year).toBe('2024');
    expect(builtArchives[0].rows).toHaveLength(1);
  });
});
