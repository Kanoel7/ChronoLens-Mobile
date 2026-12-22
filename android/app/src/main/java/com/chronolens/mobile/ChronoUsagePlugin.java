package com.chronolens.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "ChronoUsage")
public class ChronoUsagePlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context ctx = getContext();
        boolean granted = ChronoUsageHarvester.hasUsageStatsPermission(ctx);
        boolean batteryIgnored = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                batteryIgnored = pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            }
        }
        String model = (Build.MANUFACTURER != null ? Build.MANUFACTURER + " " : "") + Build.MODEL;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        ret.put("batteryOptimizationIgnored", batteryIgnored);
        ret.put("platform", "android");
        ret.put("deviceModel", model.trim());
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    @PluginMethod
    public void openUsageAccessSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open Usage Access settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open battery settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void harvestUsageEvents(PluginCall call) {
        long sinceTs = call.getLong("sinceTs", System.currentTimeMillis() - 7L * 86_400_000L);
        String deviceId = call.getString("deviceId", "android-local");
        boolean ignoreSystemUi = Boolean.TRUE.equals(call.getBoolean("ignoreSystemUi", true));
        int minIntervalSec = call.getInt("minIntervalSec", 5);

        // Remember deviceId for background WorkManager
        SharedPreferences prefs = getContext().getSharedPreferences(ChronoHarvestWorker.PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(ChronoHarvestWorker.KEY_DEVICE_ID, deviceId).apply();

        executor.execute(() -> {
            try {
                ChronoUsageHarvester.HarvestResult r = ChronoUsageHarvester.harvest(
                    getContext(), sinceTs, deviceId, ignoreSystemUi, minIntervalSec
                );
                if (r.lastEventTs > 0) {
                    prefs.edit().putLong(ChronoHarvestWorker.KEY_LAST_TS, r.lastEventTs).apply();
                }
                JSObject ret = new JSObject();
                ret.put("intervals", r.intervals);
                ret.put("lastEventTs", r.lastEventTs);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Usage harvest failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void scheduleBackgroundSync(PluginCall call) {
        int mins = Math.max(15, call.getInt("intervalMinutes", 15));
        try {
            PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(
                ChronoHarvestWorker.class, mins, TimeUnit.MINUTES
            ).build();
            WorkManager.getInstance(getContext()).enqueueUniquePeriodicWork(
                "chronolens_usage_harvest",
                ExistingPeriodicWorkPolicy.KEEP,
                req
            );
            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("WorkManager error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void softHaptic(PluginCall call) {
        String style = call.getString("style", "light");
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    View view = getActivity().getWindow().getDecorView();
                    if (view != null) {
                        int feedback;
                        if ("medium".equals(style) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            feedback = HapticFeedbackConstants.CONTEXT_CLICK;
                        } else {
                            feedback = HapticFeedbackConstants.CLOCK_TICK;
                        }
                        view.performHapticFeedback(feedback);
                    }
                } catch (Exception ignored) {
                }
            });
        }
        call.resolve();
    }
}
