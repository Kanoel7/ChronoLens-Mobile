package com.chronolens.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class ChronoHarvestWorker extends Worker {
    public static final String PREFS = "chronolens_worker_prefs";
    public static final String KEY_DEVICE_ID = "device_id";
    public static final String KEY_LAST_TS = "last_harvest_ts";

    public ChronoHarvestWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        if (!ChronoUsageHarvester.hasUsageStatsPermission(ctx)) {
            return Result.success();
        }
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String deviceId = prefs.getString(KEY_DEVICE_ID, "android-local");
        long lastTs = prefs.getLong(KEY_LAST_TS, System.currentTimeMillis() - 86_400_000L);

        ChronoUsageHarvester.HarvestResult res = ChronoUsageHarvester.harvest(
            ctx,
            Math.max(lastTs - 60_000L, System.currentTimeMillis() - 7L * 86_400_000L),
            deviceId,
            true,
            5
        );

        if (res.intervals.length() > 0) {
            ChronoDbHelper.getInstance(ctx).upsertActivities(res.intervals);
        }
        if (res.lastEventTs > 0) {
            prefs.edit().putLong(KEY_LAST_TS, res.lastEventTs).apply();
        }
        return Result.success();
    }
}
