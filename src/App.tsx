import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { motion } from 'framer-motion';
import {
  ActivityInterval,
  AnalyticsSource,
  DeviceFilter,
  DeviceInfo,
  MobileSettings,
  MobileTab,
  PeriodRecapResult,
  StatsGroupBy,
  SyncResult,
  TagDefinition,
  TagRule,
  UsagePermissionStatus,
} from './types/chronolens';
import { formatDateStr, shiftDateStr } from './lib/format';
import {
  computeDayTimeline,
  computeInsights,
  computeStatistics,
} from './services/analyticsEngine';
import {
  chronoBridge,
  isNativeAndroid,
  loadSettings,
  saveSettings,
} from './services/nativeBridge';
import {
  saveGoogleTokens,
  signInGoogleDrive,
  syncWithGoogleDrive,
} from './services/googleDriveSync';
import { syncWithDesktopLan } from './services/lanSync';
import {
  generatePeriodRecap,
  recordAiCorrection,
  runAiAutoTagDay,
  saveChatGptTokens,
  signInChatGpt,
} from './services/aiService';
import { AppHeader } from './components/AppHeader';
import { BottomDock } from './components/BottomDock';
import { TodayView } from './components/TodayView';
import { TimelineView } from './components/TimelineView';
import { StatisticsView, StatsPresetId } from './components/StatisticsView';
import { InsightsView } from './components/InsightsView';
import { SyncMoreView } from './components/SyncMoreView';
import { SyncSetupView } from './components/SyncSetupView';
import { TagsView } from './components/TagsView';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { TagBlockSheet } from './components/TagBlockSheet';
import { UpdateSheet } from './components/UpdateSheet';
import {
  checkForMobileUpdates,
  MobileUpdateInfo,
  shouldAutoCheckUpdates,
} from './services/updateService';

function computeStatsRange(preset: StatsPresetId): {
  fromDate: string;
  toDate: string;
  groupBy: StatsGroupBy;
} {
  const today = formatDateStr(new Date());
  switch (preset) {
    case '7d':
      return { fromDate: shiftDateStr(today, -6), toDate: today, groupBy: 'day' };
    case '30d':
      return { fromDate: shiftDateStr(today, -29), toDate: today, groupBy: 'day' };
    case '90d':
      return { fromDate: shiftDateStr(today, -89), toDate: today, groupBy: 'week' };
    case '1y':
      return { fromDate: shiftDateStr(today, -364), toDate: today, groupBy: 'month' };
    case 'all':
      return { fromDate: shiftDateStr(today, -720), toDate: today, groupBy: 'month' };
  }
}

export default function App() {
  const [settings, setSettings] = useState<MobileSettings>(() => loadSettings());
  const [tab, setTab] = useState<MobileTab>('today');
  const [subView, setSubView] = useState<'sync-setup' | 'tags' | 'search' | 'settings' | null>(null);
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('android');

  const [date, setDate] = useState<string>(() => formatDateStr(new Date()));
  const [todayHourlySource, setTodayHourlySource] = useState<AnalyticsSource>('tag');
  const [statsPreset, setStatsPreset] = useState<StatsPresetId>('7d');
  const [statsSource, setStatsSource] = useState<AnalyticsSource>('tag');
  const [insightsRange, setInsightsRange] = useState<number>(30);
  const [insightsSource, setInsightsSource] = useState<AnalyticsSource>('tag');

  const [activities, setActivities] = useState<ActivityInterval[]>([]);
  const [tags, setTags] = useState<TagDefinition[]>([]);
  const [rules, setRules] = useState<TagRule[]>([]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [permission, setPermission] = useState<UsagePermissionStatus | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<SyncResult | null>(null);

  const [aiRunning, setAiRunning] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [recap, setRecap] = useState<PeriodRecapResult | null>(null);
  const [recapLoading, setRecapLoading] = useState(false);

  const [updateInfo, setUpdateInfo] = useState<MobileUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateSheetOpen, setUpdateSheetOpen] = useState(false);

  const [sheet, setSheet] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    startTs: number;
    endTs: number;
    block?: ActivityInterval | null;
  }>({ open: false, mode: 'create', startTs: Date.now() - 1800_000, endTs: Date.now() });

  const updateSettings = useCallback((next: MobileSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const refreshData = useCallback(async (curSettings: MobileSettings) => {
    const perm = await chronoBridge.getPermissionStatus();
    setPermission(perm);

    // Adopt real phone model name on first native launch
    let effectiveSettings = curSettings;
    if (
      perm.platform === 'android' &&
      perm.deviceModel &&
      curSettings.deviceName === 'Android Phone'
    ) {
      effectiveSettings = { ...curSettings, deviceName: perm.deviceModel };
      setSettings(effectiveSettings);
      saveSettings(effectiveSettings);
    }

    await chronoBridge.upsertLocalDevice(effectiveSettings);

    if (perm.granted && isNativeAndroid()) {
      await chronoBridge.harvestAndroidUsage(effectiveSettings);
      await chronoBridge.scheduleBackgroundSync(15);
    }

    const store = await chronoBridge.loadAll(effectiveSettings.deviceId);
    setActivities(store.activities);
    setTags(store.tags);
    setRules(store.rules);
    setDevices(store.devices);
  }, []);

  const handleCheckUpdates = useCallback(async (openIfAvailable = false) => {
    setCheckingUpdate(true);
    try {
      const res = await checkForMobileUpdates();
      setUpdateInfo(res);
      if (openIfAvailable && res.updateAvailable) {
        setUpdateSheetOpen(true);
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  useEffect(() => {
    refreshData(settings);
    if (shouldAutoCheckUpdates()) {
      void handleCheckUpdates(false);
    }
    // Re-harvest UsageStats whenever user returns to the app (e.g. after granting Usage Access!)
    let listener: { remove: () => Promise<void> } | null = null;
    if (isNativeAndroid()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          refreshData(loadSettings());
          if (shouldAutoCheckUpdates()) {
            void handleCheckUpdates(false);
          }
        }
      }).then((h) => {
        listener = h;
      });
    }
    return () => {
      listener?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Computed views
  const todayStr = formatDateStr(new Date());
  const todayTimeline = useMemo(
    () =>
      computeDayTimeline(
        todayStr,
        activities,
        tags,
        deviceFilter,
        devices,
        todayHourlySource
      ),
    [todayStr, activities, tags, deviceFilter, devices, todayHourlySource]
  );

  const selectedDayTimeline = useMemo(
    () => computeDayTimeline(date, activities, tags, deviceFilter, devices, 'tag'),
    [date, activities, tags, deviceFilter, devices]
  );

  const statsData = useMemo(() => {
    const range = computeStatsRange(statsPreset);
    return computeStatistics(
      { ...range, source: statsSource },
      activities,
      tags,
      deviceFilter,
      devices
    );
  }, [statsPreset, statsSource, activities, tags, deviceFilter, devices]);

  const insightsData = useMemo(
    () =>
      computeInsights(
        insightsRange,
        insightsSource,
        activities,
        tags,
        deviceFilter,
        devices
      ),
    [insightsRange, insightsSource, activities, tags, deviceFilter, devices]
  );

  // Sync handlers
  const handleSyncDrive = async () => {
    setSyncing(true);
    try {
      const res = await syncWithGoogleDrive({
        settings,
        activities,
        tags,
        rules,
        onImportBundle: (b) => chronoBridge.importDeviceDayBundle(settings.deviceId, b),
        onImportTagsRules: (tr) => chronoBridge.importTagsRules(settings.deviceId, tr),
      });
      setLastSyncResult(res);
      if (res.ok) {
        updateSettings({
          ...settings,
          googleDrive: {
            ...settings.googleDrive,
            lastSyncAt: res.syncedAt,
            lastError: null,
          },
        });
        await refreshData(settings);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncLan = async (overrideUrl?: string, overrideToken?: string) => {
    const effective: MobileSettings =
      overrideUrl && overrideToken
        ? {
            ...settings,
            lanSync: {
              ...settings.lanSync,
              enabled: true,
              hostUrl: overrideUrl,
              pairToken: overrideToken,
            },
          }
        : settings;
    setSyncing(true);
    try {
      const res = await syncWithDesktopLan({
        settings: effective,
        activities,
        tags,
        rules,
        onImportBundle: (b) => chronoBridge.importDeviceDayBundle(effective.deviceId, b),
        onImportTagsRules: (tr) => chronoBridge.importTagsRules(effective.deviceId, tr),
      });
      setLastSyncResult(res);
      if (res.ok) {
        updateSettings({
          ...effective,
          lanSync: { ...effective.lanSync, enabled: true, lastSyncAt: res.syncedAt },
        });
        await refreshData(effective);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSignInDrive = async () => {
    const r = await signInGoogleDrive(settings.googleDrive.clientId);
    if (r.ok) {
      const next: MobileSettings = {
        ...settings,
        googleDrive: {
          ...settings.googleDrive,
          connected: true,
          email: r.email ?? null,
          lastError: null,
        },
      };
      updateSettings(next);
      setLastSyncResult(null);
    } else {
      setLastSyncResult({
        ok: false,
        uploadedDays: 0,
        downloadedDays: 0,
        importedIntervals: 0,
        devicesFound: 1,
        syncedAt: new Date().toISOString(),
        error: r.error,
      });
    }
  };

  const handleRunAiAutoTag = async (targetDate: string) => {
    setAiRunning(true);
    setAiMessage(null);
    try {
      const tl = targetDate === todayStr ? todayTimeline : selectedDayTimeline;
      const res = await runAiAutoTagDay({
        date: targetDate,
        timeline: tl,
        tags,
        rules,
        allActivities: activities,
        settings,
        onCreateBlocks: async (blocks) => {
          for (const b of blocks) {
            await chronoBridge.createTagBlock(settings.deviceId, b);
          }
        },
      });
      if (res.ok) {
        setAiMessage(
          `AI (${res.modelUsed}): создано ${res.blocksCreated} блоков${res.summary ? ` — ${res.summary}` : ''}`
        );
        await refreshData(settings);
      } else {
        setAiMessage(res.error || 'Не удалось выполнить AI Auto-Tag');
      }
    } finally {
      setAiRunning(false);
    }
  };

  const handleGenerateRecap = async () => {
    setRecapLoading(true);
    try {
      const res = await generatePeriodRecap({
        fromDate: insightsData.fromDate,
        toDate: insightsData.toDate,
        totalActiveHours: insightsData.totalActiveHours,
        avgDailyHours: insightsData.avgDailyActiveHours,
        avgDeepWorkHours: insightsData.avgDeepWorkHours,
        topTags: insightsData.tagDistribution,
        topApps: insightsData.topApps,
        settings,
      });
      setRecap(res);
    } finally {
      setRecapLoading(false);
    }
  };

  const subTitle =
    subView === 'sync-setup'
      ? 'Синхронизация'
      : subView === 'tags'
        ? 'Теги и авто-правила'
        : subView === 'search'
          ? 'Поиск по истории'
          : subView === 'settings'
            ? 'Настройки'
            : null;

  const syncConnected =
    settings.googleDrive.connected ||
    Boolean(settings.lanSync.hostUrl && settings.lanSync.pairToken);

  return (
    <div className="app-canvas h-full w-full flex flex-col overflow-hidden text-zinc-100">
      <AppHeader
        deviceFilter={deviceFilter}
        onChangeDevice={setDeviceFilter}
        showDeviceSwitcher={tab !== 'sync'}
        syncing={syncing}
        syncConnected={syncConnected}
        onTapSyncPill={() => {
          setTab('sync');
          setSubView('sync-setup');
        }}
        updateVersion={updateInfo?.updateAvailable ? updateInfo.latestVersion : null}
        onTapUpdatePill={() => setUpdateSheetOpen(true)}
        subViewTitle={subTitle}
        onBack={() => setSubView(null)}
      />

      <main className="flex-1 overflow-y-auto px-4 pt-3 no-scrollbar">
        <div className="max-w-md mx-auto">
          <motion.div
            key={subView ? `sub-${subView}` : `tab-${tab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
              {subView === 'sync-setup' ? (
                <SyncSetupView
                  settings={settings}
                  syncing={syncing}
                  lastSyncResult={lastSyncResult}
                  onUpdateSettings={updateSettings}
                  onSignInGoogleDrive={handleSignInDrive}
                  onDisconnectGoogleDrive={() => {
                    saveGoogleTokens(null);
                    updateSettings({
                      ...settings,
                      googleDrive: { ...settings.googleDrive, connected: false, email: null },
                    });
                  }}
                  onSyncGoogleDrive={handleSyncDrive}
                  onTestAndSyncLan={handleSyncLan}
                />
              ) : subView === 'tags' ? (
                <TagsView
                  tags={tags}
                  rules={rules}
                  onSaveTag={async (t) => {
                    await chronoBridge.saveTag(settings.deviceId, t);
                    await refreshData(settings);
                  }}
                  onDeleteTag={async (id) => {
                    await chronoBridge.deleteTag(settings.deviceId, id);
                    await refreshData(settings);
                  }}
                  onSaveRule={async (r) => {
                    await chronoBridge.saveRule(settings.deviceId, r);
                    await refreshData(settings);
                  }}
                  onDeleteRule={async (id) => {
                    await chronoBridge.deleteRule(settings.deviceId, id);
                    await refreshData(settings);
                  }}
                />
              ) : subView === 'search' ? (
                <SearchView
                  activities={activities}
                  deviceFilter={deviceFilter}
                  devices={devices}
                />
              ) : subView === 'settings' ? (
                <SettingsView
                  settings={settings}
                  permission={permission}
                  updateInfo={updateInfo}
                  checkingUpdate={checkingUpdate}
                  onCheckUpdates={() => void handleCheckUpdates(true)}
                  onOpenUpdateSheet={() => setUpdateSheetOpen(true)}
                  onUpdateSettings={updateSettings}
                  onOpenUsageSettings={() => chronoBridge.openUsageAccessSettings()}
                  onOpenBatterySettings={() => chronoBridge.openBatteryOptimizationSettings()}
                  onHarvestNow={() => refreshData(settings)}
                  onSignInChatGpt={async () => {
                    const r = await signInChatGpt();
                    if (r.ok) {
                      updateSettings({
                        ...settings,
                        chatGptConnected: true,
                        chatGptEmail: r.email ?? null,
                      });
                    } else if (r.error) {
                      setAiMessage(r.error);
                    }
                  }}
                  onDisconnectChatGpt={() => {
                    saveChatGptTokens(null);
                    updateSettings({
                      ...settings,
                      chatGptConnected: false,
                      chatGptEmail: null,
                    });
                  }}
                  onLoadDemo={async () => {
                    await chronoBridge.loadDemoDataForTesting(settings.deviceId);
                    await refreshData(settings);
                    setSubView(null);
                    setTab('today');
                  }}
                />
              ) : tab === 'today' ? (
                <TodayView
                  timeline={todayTimeline}
                  deviceFilter={deviceFilter}
                  hourlySource={todayHourlySource}
                  onChangeHourlySource={setTodayHourlySource}
                  permission={permission}
                  updateInfo={updateInfo}
                  onOpenUpdateSheet={() => setUpdateSheetOpen(true)}
                  onOpenUsageSettings={() => chronoBridge.openUsageAccessSettings()}
                  onLoadDemo={async () => {
                    await chronoBridge.loadDemoDataForTesting(settings.deviceId);
                    await refreshData(settings);
                  }}
                  aiRunning={aiRunning}
                  aiMessage={aiMessage}
                  onRunAiAutoTag={() => handleRunAiAutoTag(todayStr)}
                  onConfirmAllAi={async () => {
                    await chronoBridge.confirmAllAiTags(
                      settings.deviceId,
                      todayTimeline.dayStartTs,
                      todayTimeline.dayEndTs
                    );
                    setAiMessage(null);
                    await refreshData(settings);
                  }}
                  onDiscardAllAi={async () => {
                    await chronoBridge.discardAllAiTags(
                      settings.deviceId,
                      todayTimeline.dayStartTs,
                      todayTimeline.dayEndTs
                    );
                    setAiMessage(null);
                    await refreshData(settings);
                  }}
                />
              ) : tab === 'timeline' ? (
                <TimelineView
                  date={date}
                  onChangeDate={setDate}
                  timeline={selectedDayTimeline}
                  deviceFilter={deviceFilter}
                  aiRunning={aiRunning}
                  onRunAiAutoTag={() => handleRunAiAutoTag(date)}
                  onCreateBlock={(s, e) =>
                    setSheet({ open: true, mode: 'create', startTs: s, endTs: e })
                  }
                  onEditBlock={(b) =>
                    setSheet({
                      open: true,
                      mode: 'edit',
                      startTs: b.startTs,
                      endTs: b.endTs,
                      block: b,
                    })
                  }
                />
              ) : tab === 'stats' ? (
                <StatisticsView
                  preset={statsPreset}
                  onChangePreset={setStatsPreset}
                  source={statsSource}
                  onChangeSource={setStatsSource}
                  data={statsData}
                />
              ) : tab === 'insights' ? (
                <InsightsView
                  rangeDays={insightsRange}
                  onChangeRange={setInsightsRange}
                  source={insightsSource}
                  onChangeSource={setInsightsSource}
                  data={insightsData}
                  recap={recap}
                  recapLoading={recapLoading}
                  onGenerateRecap={handleGenerateRecap}
                />
              ) : (
                <SyncMoreView
                  settings={settings}
                  devices={devices}
                  syncing={syncing}
                  updateInfo={updateInfo}
                  onQuickSync={() => {
                    if (settings.googleDrive.connected) void handleSyncDrive();
                    else if (settings.lanSync.hostUrl) void handleSyncLan();
                    else setSubView('sync-setup');
                  }}
                  onOpenUpdateSheet={() => setUpdateSheetOpen(true)}
                  onOpenSubView={setSubView}
                />
              )}
          </motion.div>
        </div>
      </main>

      {!subView && (
        <div className="fixed bottom-0 left-0 right-0 h-20 pointer-events-none z-20 bg-gradient-to-t from-[#09090d] via-[#09090d]/70 to-transparent" />
      )}
      {!subView && <BottomDock activeTab={tab} onChangeTab={setTab} />}

      <TagBlockSheet
        open={sheet.open}
        mode={sheet.mode}
        startTs={sheet.startTs}
        endTs={sheet.endTs}
        block={sheet.block}
        tags={tags}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onSave={async (payload) => {
          if (sheet.mode === 'edit' && sheet.block) {
            const tagChanged =
              sheet.block.name.toLowerCase() !== payload.tagName.toLowerCase();
            if (tagChanged && sheet.block.source === 'ai') {
              recordAiCorrection({
                wrongTag: sheet.block.name,
                correctTag: payload.tagName,
                startTs: payload.startTs,
                endTs: payload.endTs,
                allActivities: activities,
                notes: payload.notes || null,
              });
            }
            await chronoBridge.updateTagBlock(settings.deviceId, {
              ...sheet.block,
              name: payload.tagName,
              tagId: payload.tagId,
              color: payload.color,
              startTs: payload.startTs,
              endTs: payload.endTs,
              detail: payload.notes || null,
              source: tagChanged ? 'manual' : sheet.block.source,
              isAiUnreviewed: false,
            });
          } else {
            await chronoBridge.createTagBlock(settings.deviceId, {
              deviceId: settings.deviceId,
              devicePlatform: 'android',
              track: 'tag',
              startTs: payload.startTs,
              endTs: payload.endTs,
              name: payload.tagName,
              detail: payload.notes || null,
              processName: null,
              color: payload.color,
              tagId: payload.tagId,
              source: 'manual',
              aiConfidence: null,
              isAiUnreviewed: false,
            });
          }
          setSheet((s) => ({ ...s, open: false }));
          await refreshData(settings);
        }}
        onDelete={
          sheet.mode === 'edit' && sheet.block
            ? async () => {
                await chronoBridge.deleteActivity(settings.deviceId, sheet.block!.id);
                setSheet((s) => ({ ...s, open: false }));
                await refreshData(settings);
              }
            : undefined
        }
      />
      <UpdateSheet
        open={updateSheetOpen}
        info={updateInfo}
        onClose={() => setUpdateSheetOpen(false)}
      />
    </div>
  );
}
