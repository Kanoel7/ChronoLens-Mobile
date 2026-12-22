package com.chronolens.mobile;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

public class ChronoUsageHarvester {
    private static final String[] SOFT_PALETTE = {
        "#818cf8", "#38bdf8", "#34d399", "#fbbf24", "#f472b6",
        "#a78bfa", "#2dd4bf", "#fb923c", "#60a5fa", "#c084fc"
    };

    private static final Set<String> SYSTEM_NOISE_PACKAGES = new HashSet<>(Arrays.asList(
        "com.android.systemui",
        "com.google.android.apps.nexuslauncher",
        "com.sec.android.app.launcher",
        "com.miui.home",
        "com.mi.android.globallauncher",
        "com.android.launcher",
        "com.android.launcher3",
        "com.huawei.android.launcher",
        "com.oppo.launcher",
        "com.oneplus.launcher",
        "com.realme.launcher",
        "com.nothing.launcher",
        "com.teslacoilsw.launcher",
        "android"
    ));

    private static boolean isLauncherOrSystemNoise(String pkg) {
        if (pkg == null) return true;
        if (SYSTEM_NOISE_PACKAGES.contains(pkg)) return true;
        String lower = pkg.toLowerCase();
        return lower.contains("launcher") || lower.endsWith(".home") || lower.equals("com.miui.securitycenter");
    }

    public static boolean hasUsageStatsPermission(Context ctx) {
        AppOpsManager appOps = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;
        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        } else {
            mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    private static String hashColor(String str) {
        int h = 0;
        for (int i = 0; i < str.length(); i++) {
            h = (h * 31) + str.charAt(i);
        }
        int idx = Math.abs(h) % SOFT_PALETTE.length;
        return SOFT_PALETTE[idx];
    }

    private static String resolveAppName(PackageManager pm, Map<String, String> cache, String pkg) {
        if (cache.containsKey(pkg)) return cache.get(pkg);
        String label = pkg;
        try {
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            CharSequence cs = pm.getApplicationLabel(ai);
            if (cs != null && cs.length() > 0) {
                label = cs.toString();
            }
        } catch (Exception ignored) {
            int lastDot = pkg.lastIndexOf('.');
            if (lastDot >= 0 && lastDot < pkg.length() - 1) {
                String tail = pkg.substring(lastDot + 1);
                label = Character.toUpperCase(tail.charAt(0)) + tail.substring(1);
            }
        }
        cache.put(pkg, label);
        return label;
    }

    public static class HarvestResult {
        public final JSONArray intervals = new JSONArray();
        public long lastEventTs = 0L;
    }

    public static HarvestResult harvest(
        Context ctx,
        long sinceTs,
        String deviceId,
        boolean ignoreSystemUi,
        int minIntervalSec
    ) {
        HarvestResult res = new HarvestResult();
        if (!hasUsageStatsPermission(ctx)) return res;

        UsageStatsManager usm = (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return res;

        long now = System.currentTimeMillis();
        long start = Math.max(sinceTs, now - 10L * 86_400_000L);
        if (start >= now) return res;

        UsageEvents events = usm.queryEvents(start, now);
        if (events == null) return res;

        PackageManager pm = ctx.getPackageManager();
        Map<String, String> labelCache = new HashMap<>();

        String currentPkg = null;
        long currentStart = 0L;
        long minDurMs = Math.max(1, minIntervalSec) * 1000L;

        UsageEvents.Event evt = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(evt);
            long ts = evt.getTimeStamp();
            int type = evt.getEventType();
            String pkg = evt.getPackageName();
            if (ts > res.lastEventTs) res.lastEventTs = ts;

            boolean isResume = type == UsageEvents.Event.MOVE_TO_FOREGROUND
                || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == UsageEvents.Event.ACTIVITY_RESUMED);

            boolean isPause = type == UsageEvents.Event.MOVE_TO_BACKGROUND
                || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == UsageEvents.Event.ACTIVITY_PAUSED);

            boolean isScreenOff = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                && (type == UsageEvents.Event.SCREEN_NON_INTERACTIVE || type == UsageEvents.Event.KEYGUARD_SHOWN));

            if (isResume && pkg != null) {
                // Close previous app interval if switching apps
                if (currentPkg != null && !currentPkg.equals(pkg) && ts > currentStart) {
                    emitInterval(res.intervals, deviceId, currentPkg, currentStart, ts, minDurMs, ignoreSystemUi, pm, labelCache);
                    currentPkg = pkg;
                    currentStart = ts;
                } else if (currentPkg == null) {
                    currentPkg = pkg;
                    currentStart = ts;
                }
            } else if ((isPause && pkg != null && pkg.equals(currentPkg)) || isScreenOff) {
                if (currentPkg != null && ts > currentStart) {
                    emitInterval(res.intervals, deviceId, currentPkg, currentStart, ts, minDurMs, ignoreSystemUi, pm, labelCache);
                }
                currentPkg = null;
                currentStart = 0L;
            }
        }

        // Flush currently open foreground app up to now (capped at 2 hours to avoid stale sessions)
        if (currentPkg != null && now > currentStart && (now - currentStart) < 2L * 3_600_000L) {
            emitInterval(res.intervals, deviceId, currentPkg, currentStart, now, minDurMs, ignoreSystemUi, pm, labelCache);
        }

        return res;
    }

    private static void emitInterval(
        JSONArray out,
        String deviceId,
        String pkg,
        long startTs,
        long endTs,
        long minDurMs,
        boolean ignoreSystemUi,
        PackageManager pm,
        Map<String, String> labelCache
    ) {
        long dur = endTs - startTs;
        if (dur < minDurMs) return;
        // Sanity cap: single continuous event shouldn't exceed 6h without screen event
        if (dur > 6L * 3_600_000L) endTs = startTs + 6L * 3_600_000L;
        if (ignoreSystemUi && isLauncherOrSystemNoise(pkg)) return;

        String appName = resolveAppName(pm, labelCache, pkg);
        String color = hashColor(appName);

        try {
            // App track interval
            JSONObject appObj = new JSONObject();
            appObj.put("deviceId", deviceId);
            appObj.put("devicePlatform", "android");
            appObj.put("track", "app");
            appObj.put("startTs", startTs);
            appObj.put("endTs", endTs);
            appObj.put("name", appName);
            appObj.put("detail", JSONObject.NULL);
            appObj.put("processName", pkg);
            appObj.put("color", color);
            appObj.put("tagId", JSONObject.NULL);
            appObj.put("source", "tracker");
            appObj.put("sourceKey", deviceId + ":app:" + startTs + ":" + pkg);
            appObj.put("aiConfidence", JSONObject.NULL);
            appObj.put("isAiUnreviewed", false);
            out.put(appObj);

            // Matching Active usage interval
            JSONObject usageObj = new JSONObject();
            usageObj.put("deviceId", deviceId);
            usageObj.put("devicePlatform", "android");
            usageObj.put("track", "usage");
            usageObj.put("startTs", startTs);
            usageObj.put("endTs", endTs);
            usageObj.put("name", "Active");
            usageObj.put("detail", JSONObject.NULL);
            usageObj.put("processName", JSONObject.NULL);
            usageObj.put("color", "#34d399");
            usageObj.put("tagId", JSONObject.NULL);
            usageObj.put("source", "tracker");
            usageObj.put("sourceKey", deviceId + ":usage:" + startTs + ":Active");
            usageObj.put("aiConfidence", JSONObject.NULL);
            usageObj.put("isAiUnreviewed", false);
            out.put(usageObj);
        } catch (Exception ignored) {
        }
    }
}
