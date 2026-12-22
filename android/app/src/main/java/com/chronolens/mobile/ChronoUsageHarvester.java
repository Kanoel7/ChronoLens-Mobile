package com.chronolens.mobile;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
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

    public static String resolveBrandColor(String appName, String pkg) {
        String hay = ((appName != null ? appName : "") + " " + (pkg != null ? pkg : "")).toLowerCase();
        if (hay.contains("youtube")) return "#ef4444";
        if (hay.contains("telegram")) return "#38bdf8";
        if (hay.contains("instagram")) return "#ec4899";
        if (hay.contains("whatsapp")) return "#22c55e";
        if (hay.contains("spotify")) return "#1db954";
        if (hay.contains("discord")) return "#6366f1";
        if (hay.contains("tiktok") || hay.contains("musically")) return "#f43f5e";
        if (hay.contains("netflix")) return "#dc2626";
        if (hay.contains("twitch")) return "#a855f7";
        if (hay.contains("reddit")) return "#f97316";
        if (hay.contains("maps") || hay.contains("карты") || hay.contains("2gis") || hay.contains("2гис") || hay.contains("waze") || hay.contains("navigator") || hay.contains("навигатор")) return "#22c55e";
        if (hay.contains("chrome")) return "#f59e0b";
        if (hay.contains("firefox")) return "#fb923c";
        if (hay.contains("gmail") || hay.contains("mail")) return "#f87171";
        if (hay.contains("vending") || hay.contains("google play")) return "#10b981";
        if (hay.contains("openai") || hay.contains("chatgpt")) return "#10b981";
        if (hay.contains("t3 code") || hay.contains("chronolens")) return "#818cf8";
        if (hay.contains("drive") || hay.contains("диск")) return "#38bdf8";
        if (hay.contains("calendar") || hay.contains("календар")) return "#60a5fa";
        if (hay.contains("keep") || hay.contains("заметк") || hay.contains("notes")) return "#fbbf24";
        if (hay.contains("translate") || hay.contains("перевод")) return "#60a5fa";
        if (hay.contains("phone") || hay.contains("dialer") || hay.contains("телефон")) return "#22c55e";
        if (hay.contains("gallery") || hay.contains("photos") || hay.contains("галерея") || hay.contains("фото")) return "#fbbf24";
        if (hay.contains("camera") || hay.contains("камера")) return "#38bdf8";
        if (hay.contains("clock") || hay.contains("часы")) return "#60a5fa";
        if (hay.contains("settings") || hay.contains("настройк")) return "#94a3b8";
        return null;
    }

    /**
     * Automatically samples the installed app's launcher icon to extract its dominant vibrant color.
     */
    public static String extractIconDominantColor(PackageManager pm, Map<String, String> colorCache, String pkg, String appName) {
        if (colorCache.containsKey(pkg)) return colorCache.get(pkg);
        String brand = resolveBrandColor(appName, pkg);
        if (brand != null) {
            colorCache.put(pkg, brand);
            return brand;
        }
        try {
            Drawable drawable = pm.getApplicationIcon(pkg);
            Bitmap bmp;
            if (drawable instanceof BitmapDrawable && ((BitmapDrawable) drawable).getBitmap() != null) {
                bmp = Bitmap.createScaledBitmap(((BitmapDrawable) drawable).getBitmap(), 24, 24, true);
            } else {
                bmp = Bitmap.createBitmap(24, 24, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bmp);
                drawable.setBounds(0, 0, 24, 24);
                drawable.draw(canvas);
            }

            // Bucket hues (12 hue buckets of 30 deg) weighted by saturation & brightness
            float[] bucketWeight = new float[12];
            float[] bucketHueSum = new float[12];
            float[] bucketSatSum = new float[12];
            float[] hsv = new float[3];

            for (int y = 0; y < bmp.getHeight(); y++) {
                for (int x = 0; x < bmp.getWidth(); x++) {
                    int px = bmp.getPixel(x, y);
                    if (Color.alpha(px) < 150) continue;
                    Color.colorToHSV(px, hsv);
                    float s = hsv[1];
                    float v = hsv[2];
                    // Skip near-white, near-black, and flat grays
                    if (s < 0.25f || v < 0.2f || (s < 0.15f && v > 0.85f)) continue;
                    int b = ((int) (hsv[0] / 30f)) % 12;
                    float w = s * v;
                    bucketWeight[b] += w;
                    bucketHueSum[b] += hsv[0] * w;
                    bucketSatSum[b] += s * w;
                }
            }

            int best = -1;
            float bestW = 0f;
            for (int i = 0; i < 12; i++) {
                if (bucketWeight[i] > bestW) {
                    bestW = bucketWeight[i];
                    best = i;
                }
            }
            if (best >= 0 && bestW > 2.0f) {
                float avgHue = bucketHueSum[best] / bestW;
                float avgSat = Math.min(0.82f, Math.max(0.55f, bucketSatSum[best] / bestW));
                int outColor = Color.HSVToColor(new float[]{avgHue, avgSat, 0.92f});
                String hex = String.format("#%06x", (0xFFFFFF & outColor));
                colorCache.put(pkg, hex);
                return hex;
            }
        } catch (Exception ignored) {
        }
        String fallback = hashColor(appName);
        colorCache.put(pkg, fallback);
        return fallback;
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
        Map<String, String> colorCache = new HashMap<>();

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
                    emitInterval(res.intervals, deviceId, currentPkg, currentStart, ts, minDurMs, ignoreSystemUi, pm, labelCache, colorCache);
                    currentPkg = pkg;
                    currentStart = ts;
                } else if (currentPkg == null) {
                    currentPkg = pkg;
                    currentStart = ts;
                }
            } else if ((isPause && pkg != null && pkg.equals(currentPkg)) || isScreenOff) {
                if (currentPkg != null && ts > currentStart) {
                    emitInterval(res.intervals, deviceId, currentPkg, currentStart, ts, minDurMs, ignoreSystemUi, pm, labelCache, colorCache);
                }
                currentPkg = null;
                currentStart = 0L;
            }
        }

        // Flush currently open foreground app up to now (capped at 2 hours to avoid stale sessions)
        if (currentPkg != null && now > currentStart && (now - currentStart) < 2L * 3_600_000L) {
            emitInterval(res.intervals, deviceId, currentPkg, currentStart, now, minDurMs, ignoreSystemUi, pm, labelCache, colorCache);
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
        Map<String, String> labelCache,
        Map<String, String> colorCache
    ) {
        long dur = endTs - startTs;
        if (dur < minDurMs) return;
        // Sanity cap: single continuous event shouldn't exceed 6h without screen event
        if (dur > 6L * 3_600_000L) endTs = startTs + 6L * 3_600_000L;
        if (ignoreSystemUi && isLauncherOrSystemNoise(pkg)) return;

        String appName = resolveAppName(pm, labelCache, pkg);
        String color = extractIconDominantColor(pm, colorCache, pkg, appName);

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
