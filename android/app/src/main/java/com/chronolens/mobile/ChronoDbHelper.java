package com.chronolens.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class ChronoDbHelper extends SQLiteOpenHelper {
    private static final String DB_NAME = "chronolens.db";
    private static final int DB_VERSION = 1;
    private static ChronoDbHelper instance;

    public static synchronized ChronoDbHelper getInstance(Context ctx) {
        if (instance == null) {
            instance = new ChronoDbHelper(ctx.getApplicationContext());
        }
        return instance;
    }

    private ChronoDbHelper(Context context) {
        super(context, DB_NAME, null, DB_VERSION);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.enableWriteAheadLogging();
        db.setForeignKeyConstraintsEnabled(true);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS devices (" +
            "  id TEXT PRIMARY KEY," +
            "  name TEXT NOT NULL," +
            "  platform TEXT NOT NULL DEFAULT 'android'," +
            "  last_sync_at TEXT" +
            ");"
        );
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS tags (" +
            "  id INTEGER PRIMARY KEY AUTOINCREMENT," +
            "  name TEXT NOT NULL UNIQUE," +
            "  color TEXT NOT NULL," +
            "  parent_id INTEGER," +
            "  is_archived INTEGER NOT NULL DEFAULT 0," +
            "  created_at TEXT NOT NULL" +
            ");"
        );
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS activities (" +
            "  id INTEGER PRIMARY KEY AUTOINCREMENT," +
            "  device_id TEXT NOT NULL," +
            "  device_platform TEXT NOT NULL DEFAULT 'android'," +
            "  track TEXT NOT NULL," +
            "  start_ts INTEGER NOT NULL," +
            "  end_ts INTEGER NOT NULL," +
            "  name TEXT NOT NULL," +
            "  detail TEXT," +
            "  process_name TEXT," +
            "  color TEXT," +
            "  tag_id INTEGER," +
            "  source TEXT NOT NULL DEFAULT 'tracker'," +
            "  source_key TEXT," +
            "  ai_confidence REAL," +
            "  is_ai_unreviewed INTEGER NOT NULL DEFAULT 0" +
            ");"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_act_device_time ON activities(device_id, start_ts, end_ts);");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_act_track_time ON activities(track, start_ts);");
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS idx_act_source_key ON activities(source_key) WHERE source_key IS NOT NULL;");
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS tag_rules (" +
            "  id INTEGER PRIMARY KEY AUTOINCREMENT," +
            "  name TEXT NOT NULL," +
            "  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE," +
            "  match_app TEXT," +
            "  match_title TEXT," +
            "  match_url TEXT," +
            "  priority INTEGER NOT NULL DEFAULT 10," +
            "  enabled INTEGER NOT NULL DEFAULT 1" +
            ");"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Reserved for future schema migrations
    }

    private static String nowIso() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        return sdf.format(new Date());
    }

    public synchronized JSObject loadAllAsJSObject() {
        SQLiteDatabase db = getReadableDatabase();
        JSObject result = new JSObject();

        // Devices
        JSArray devices = new JSArray();
        try (Cursor c = db.rawQuery("SELECT id, name, platform, last_sync_at FROM devices ORDER BY id", null)) {
            while (c.moveToNext()) {
                JSObject d = new JSObject();
                d.put("id", c.getString(0));
                d.put("name", c.getString(1));
                d.put("platform", c.getString(2));
                d.put("lastSyncAt", c.isNull(3) ? JSONObject.NULL : c.getString(3));
                devices.put(d);
            }
        }
        result.put("devices", devices);

        // Tags
        JSArray tags = new JSArray();
        Map<Long, String> tagNames = new HashMap<>();
        Map<Long, String> tagColors = new HashMap<>();
        try (Cursor c = db.rawQuery("SELECT id, name, color, parent_id, is_archived, created_at FROM tags ORDER BY name", null)) {
            while (c.moveToNext()) {
                long id = c.getLong(0);
                String name = c.getString(1);
                String color = c.getString(2);
                tagNames.put(id, name);
                tagColors.put(id, color);
                JSObject t = new JSObject();
                t.put("id", id);
                t.put("name", name);
                t.put("color", color);
                t.put("parentId", c.isNull(3) ? JSONObject.NULL : c.getLong(3));
                t.put("isArchived", c.getInt(4) != 0);
                t.put("createdAt", c.getString(5));
                tags.put(t);
            }
        }
        result.put("tags", tags);

        // Rules
        JSArray rules = new JSArray();
        try (Cursor c = db.rawQuery("SELECT id, name, tag_id, match_app, match_title, match_url, priority, enabled FROM tag_rules ORDER BY priority DESC, id ASC", null)) {
            while (c.moveToNext()) {
                long tagId = c.getLong(2);
                JSObject r = new JSObject();
                r.put("id", c.getLong(0));
                r.put("name", c.getString(1));
                r.put("tagId", tagId);
                r.put("tagName", tagNames.get(tagId));
                r.put("tagColor", tagColors.get(tagId));
                r.put("matchApp", c.isNull(3) ? JSONObject.NULL : c.getString(3));
                r.put("matchTitle", c.isNull(4) ? JSONObject.NULL : c.getString(4));
                r.put("matchUrl", c.isNull(5) ? JSONObject.NULL : c.getString(5));
                r.put("priority", c.getInt(6));
                r.put("enabled", c.getInt(7) != 0);
                rules.put(r);
            }
        }
        result.put("rules", rules);

        // Activities (last 365 days cap for snappy JS hydration)
        long cutoff = System.currentTimeMillis() - 365L * 86_400_000L;
        JSArray activities = new JSArray();
        try (Cursor c = db.rawQuery(
                "SELECT id, device_id, device_platform, track, start_ts, end_ts, name, detail, process_name, color, tag_id, source, ai_confidence, is_ai_unreviewed " +
                "FROM activities WHERE end_ts >= ? ORDER BY start_ts ASC",
                new String[]{String.valueOf(cutoff)})) {
            while (c.moveToNext()) {
                JSObject a = new JSObject();
                a.put("id", c.getLong(0));
                a.put("deviceId", c.getString(1));
                a.put("devicePlatform", c.getString(2));
                a.put("track", c.getString(3));
                a.put("startTs", c.getLong(4));
                a.put("endTs", c.getLong(5));
                a.put("name", c.getString(6));
                a.put("detail", c.isNull(7) ? JSONObject.NULL : c.getString(7));
                a.put("processName", c.isNull(8) ? JSONObject.NULL : c.getString(8));
                a.put("color", c.isNull(9) ? JSONObject.NULL : c.getString(9));
                a.put("tagId", c.isNull(10) ? JSONObject.NULL : c.getLong(10));
                a.put("source", c.getString(11));
                a.put("aiConfidence", c.isNull(12) ? JSONObject.NULL : c.getDouble(12));
                a.put("isAiUnreviewed", c.getInt(13) != 0);
                activities.put(a);
            }
        }
        result.put("activities", activities);
        return result;
    }

    public synchronized int upsertActivities(JSONArray intervals) {
        SQLiteDatabase db = getWritableDatabase();
        int inserted = 0;
        db.beginTransaction();
        try {
            for (int i = 0; i < intervals.length(); i++) {
                JSONObject obj = intervals.optJSONObject(i);
                if (obj == null) continue;
                long startTs = obj.optLong("startTs", 0);
                long endTs = obj.optLong("endTs", 0);
                if (endTs <= startTs) continue;

                String deviceId = obj.optString("deviceId", "android-local");
                String track = obj.optString("track", "app");
                String name = obj.optString("name", "Unknown");
                String proc = obj.isNull("processName") ? null : obj.optString("processName", null);
                String sourceKey = obj.optString("sourceKey", "");
                if (sourceKey.isEmpty()) {
                    sourceKey = deviceId + ":" + track + ":" + startTs + ":" + (proc != null ? proc : name);
                }

                ContentValues cv = new ContentValues();
                cv.put("device_id", deviceId);
                cv.put("device_platform", obj.optString("devicePlatform", "android"));
                cv.put("track", track);
                cv.put("start_ts", startTs);
                cv.put("end_ts", endTs);
                cv.put("name", name);
                if (!obj.isNull("detail")) cv.put("detail", obj.optString("detail"));
                if (proc != null) cv.put("process_name", proc);
                if (!obj.isNull("color")) cv.put("color", obj.optString("color"));
                if (!obj.isNull("tagId")) cv.put("tag_id", obj.optLong("tagId"));
                cv.put("source", obj.optString("source", "tracker"));
                cv.put("source_key", sourceKey);
                if (!obj.isNull("aiConfidence")) cv.put("ai_confidence", obj.optDouble("aiConfidence"));
                cv.put("is_ai_unreviewed", obj.optBoolean("isAiUnreviewed", false) ? 1 : 0);

                long row = db.insertWithOnConflict("activities", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
                if (row > 0) inserted++;
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        return inserted;
    }

    public synchronized int importDeviceDayBundle(String bundleJson) throws Exception {
        JSONObject bundle = new JSONObject(bundleJson);
        String deviceId = bundle.getString("deviceId");
        String deviceName = bundle.optString("deviceName", deviceId);
        String platform = bundle.optString("platform", "windows");
        String dateStr = bundle.getString("date");
        String exportedAt = bundle.optString("exportedAt", nowIso());
        JSONArray acts = bundle.optJSONArray("activities");

        String[] parts = dateStr.split("-");
        Calendar cal = Calendar.getInstance();
        cal.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), 0, 0, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long dayStart = cal.getTimeInMillis();
        cal.add(Calendar.DAY_OF_MONTH, 1);
        long dayEnd = cal.getTimeInMillis();

        SQLiteDatabase db = getWritableDatabase();
        Map<String, Long> tagIdByName = new HashMap<>();
        try (Cursor c = db.rawQuery("SELECT id, lower(name) FROM tags", null)) {
            while (c.moveToNext()) tagIdByName.put(c.getString(1), c.getLong(0));
        }

        int imported = 0;
        db.beginTransaction();
        try {
            // Upsert device record
            ContentValues dcv = new ContentValues();
            dcv.put("id", deviceId);
            dcv.put("name", deviceName);
            dcv.put("platform", platform);
            dcv.put("last_sync_at", exportedAt);
            db.insertWithOnConflict("devices", null, dcv, SQLiteDatabase.CONFLICT_REPLACE);

            // Replace this device's intervals inside this day atomically
            db.delete(
                "activities",
                "device_id = ? AND end_ts > ? AND start_ts < ?",
                new String[]{deviceId, String.valueOf(dayStart), String.valueOf(dayEnd)}
            );

            if (acts != null) {
                for (int i = 0; i < acts.length(); i++) {
                    JSONObject a = acts.optJSONObject(i);
                    if (a == null) continue;
                    long s = a.optLong("startTs", 0);
                    long e = a.optLong("endTs", 0);
                    if (e <= s) continue;

                    String track = a.optString("track", "app");
                    String name = a.optString("name", "Unknown");
                    String tagName = a.isNull("tagName") ? null : a.optString("tagName", null);
                    Long tagId = tagName != null ? tagIdByName.get(tagName.toLowerCase(Locale.ROOT)) : null;

                    ContentValues cv = new ContentValues();
                    cv.put("device_id", deviceId);
                    cv.put("device_platform", platform);
                    cv.put("track", track);
                    cv.put("start_ts", s);
                    cv.put("end_ts", e);
                    cv.put("name", name);
                    if (!a.isNull("detail")) cv.put("detail", a.optString("detail"));
                    if (!a.isNull("processName")) cv.put("process_name", a.optString("processName"));
                    if (!a.isNull("color")) cv.put("color", a.optString("color"));
                    if (tagId != null) cv.put("tag_id", tagId);
                    cv.put("source", a.optString("source", "tracker"));
                    cv.put("source_key", "sync:" + deviceId + ":" + track + ":" + s + ":" + i);
                    if (!a.isNull("aiConfidence")) cv.put("ai_confidence", a.optDouble("aiConfidence"));
                    cv.put("is_ai_unreviewed", a.optBoolean("isAiUnreviewed", false) ? 1 : 0);

                    db.insertWithOnConflict("activities", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
                    imported++;
                }
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        return imported;
    }

    public synchronized long createTagBlock(JSONObject b) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("device_id", b.optString("deviceId", "android-local"));
        cv.put("device_platform", b.optString("devicePlatform", "android"));
        cv.put("track", "tag");
        cv.put("start_ts", b.optLong("startTs"));
        cv.put("end_ts", b.optLong("endTs"));
        cv.put("name", b.optString("name", "Tag"));
        if (!b.isNull("detail")) cv.put("detail", b.optString("detail"));
        if (!b.isNull("color")) cv.put("color", b.optString("color"));
        if (!b.isNull("tagId")) cv.put("tag_id", b.optLong("tagId"));
        cv.put("source", b.optString("source", "manual"));
        if (!b.isNull("aiConfidence")) cv.put("ai_confidence", b.optDouble("aiConfidence"));
        cv.put("is_ai_unreviewed", b.optBoolean("isAiUnreviewed", false) ? 1 : 0);
        return db.insert("activities", null, cv);
    }

    public synchronized void updateTagBlock(JSONObject b) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("start_ts", b.optLong("startTs"));
        cv.put("end_ts", b.optLong("endTs"));
        cv.put("name", b.optString("name", "Tag"));
        if (b.isNull("detail")) cv.putNull("detail"); else cv.put("detail", b.optString("detail"));
        if (!b.isNull("color")) cv.put("color", b.optString("color"));
        if (b.isNull("tagId")) cv.putNull("tag_id"); else cv.put("tag_id", b.optLong("tagId"));
        if (!b.isNull("source")) cv.put("source", b.optString("source"));
        cv.put("is_ai_unreviewed", b.optBoolean("isAiUnreviewed", false) ? 1 : 0);
        db.update("activities", cv, "id = ?", new String[]{String.valueOf(b.optLong("id"))});
    }

    public synchronized void deleteActivity(long id) {
        getWritableDatabase().delete("activities", "id = ?", new String[]{String.valueOf(id)});
    }

    public synchronized void confirmAllAiTags(long dayStart, long dayEnd) {
        ContentValues cv = new ContentValues();
        cv.put("is_ai_unreviewed", 0);
        getWritableDatabase().update(
            "activities",
            cv,
            "track = 'tag' AND is_ai_unreviewed = 1 AND end_ts > ? AND start_ts < ?",
            new String[]{String.valueOf(dayStart), String.valueOf(dayEnd)}
        );
    }

    public synchronized void discardAllAiTags(long dayStart, long dayEnd) {
        getWritableDatabase().delete(
            "activities",
            "track = 'tag' AND is_ai_unreviewed = 1 AND end_ts > ? AND start_ts < ?",
            new String[]{String.valueOf(dayStart), String.valueOf(dayEnd)}
        );
    }

    public synchronized long saveTag(JSONObject t) {
        SQLiteDatabase db = getWritableDatabase();
        String name = t.optString("name", "").trim();
        String color = t.optString("color", "#818cf8");
        if (!t.isNull("id") && t.optLong("id", 0) > 0) {
            long id = t.optLong("id");
            ContentValues cv = new ContentValues();
            cv.put("name", name);
            cv.put("color", color);
            db.update("tags", cv, "id = ?", new String[]{String.valueOf(id)});
            return id;
        }
        try (Cursor c = db.rawQuery("SELECT id FROM tags WHERE lower(name) = lower(?)", new String[]{name})) {
            if (c.moveToFirst()) return c.getLong(0);
        }
        ContentValues cv = new ContentValues();
        cv.put("name", name);
        cv.put("color", color);
        cv.put("is_archived", 0);
        cv.put("created_at", nowIso());
        return db.insert("tags", null, cv);
    }

    public synchronized void deleteTag(long id) {
        getWritableDatabase().delete("tags", "id = ?", new String[]{String.valueOf(id)});
    }

    public synchronized long saveRule(JSONObject r) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("name", r.optString("name", "Rule"));
        cv.put("tag_id", r.optLong("tagId"));
        if (!r.isNull("matchApp")) cv.put("match_app", r.optString("matchApp"));
        if (!r.isNull("matchTitle")) cv.put("match_title", r.optString("matchTitle"));
        if (!r.isNull("matchUrl")) cv.put("match_url", r.optString("matchUrl"));
        cv.put("priority", r.optInt("priority", 10));
        cv.put("enabled", r.optBoolean("enabled", true) ? 1 : 0);
        if (!r.isNull("id") && r.optLong("id", 0) > 0) {
            long id = r.optLong("id");
            db.update("tag_rules", cv, "id = ?", new String[]{String.valueOf(id)});
            return id;
        }
        return db.insert("tag_rules", null, cv);
    }

    public synchronized void deleteRule(long id) {
        getWritableDatabase().delete("tag_rules", "id = ?", new String[]{String.valueOf(id)});
    }

    public synchronized void importTagsRules(String bundleJson) throws Exception {
        JSONObject bundle = new JSONObject(bundleJson);
        JSONArray tags = bundle.optJSONArray("tags");
        if (tags != null) {
            for (int i = 0; i < tags.length(); i++) {
                JSONObject t = tags.optJSONObject(i);
                if (t != null) saveTag(t);
            }
        }
        SQLiteDatabase db = getWritableDatabase();
        Map<String, Long> tagIdByName = new HashMap<>();
        try (Cursor c = db.rawQuery("SELECT id, lower(name) FROM tags", null)) {
            while (c.moveToNext()) tagIdByName.put(c.getString(1), c.getLong(0));
        }
        JSONArray rules = bundle.optJSONArray("rules");
        if (rules != null) {
            for (int i = 0; i < rules.length(); i++) {
                JSONObject r = rules.optJSONObject(i);
                if (r == null) continue;
                String tagName = r.optString("tagName", "");
                Long tid = tagIdByName.get(tagName.toLowerCase(Locale.ROOT));
                if (tid == null) continue;
                String ruleName = r.optString("name", "");
                boolean exists = false;
                try (Cursor c = db.rawQuery("SELECT 1 FROM tag_rules WHERE lower(name) = lower(?)", new String[]{ruleName})) {
                    exists = c.moveToFirst();
                }
                if (!exists) {
                    r.put("tagId", tid);
                    saveRule(r);
                }
            }
        }
    }

    public synchronized void upsertDevice(JSONObject d) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("id", d.optString("id", "android-local"));
        cv.put("name", d.optString("name", "Android Phone"));
        cv.put("platform", d.optString("platform", "android"));
        cv.put("last_sync_at", d.optString("lastSyncAt", nowIso()));
        db.insertWithOnConflict("devices", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    public synchronized void refreshInstalledAppColors(Context ctx) {
        SQLiteDatabase db = getWritableDatabase();
        PackageManager pm = ctx.getPackageManager();
        Map<String, String> cache = new HashMap<>();
        Map<String, String> updates = new HashMap<>();
        try (Cursor c = db.rawQuery(
            "SELECT DISTINCT process_name, name FROM activities WHERE track = 'app' AND process_name IS NOT NULL AND process_name != ''",
            null
        )) {
            while (c.moveToNext()) {
                String pkg = c.getString(0);
                String name = c.getString(1);
                if (pkg == null || pkg.isEmpty()) continue;
                String color = ChronoUsageHarvester.extractIconDominantColor(pm, cache, pkg, name != null ? name : pkg);
                if (color != null && !color.isEmpty()) {
                    updates.put(pkg, color);
                }
            }
        } catch (Exception ignored) {
            return;
        }
        if (updates.isEmpty()) return;
        db.beginTransaction();
        try {
            ContentValues cv = new ContentValues();
            for (Map.Entry<String, String> entry : updates.entrySet()) {
                cv.clear();
                cv.put("color", entry.getValue());
                db.update("activities", cv, "track = 'app' AND process_name = ?", new String[]{entry.getKey()});
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }
}
