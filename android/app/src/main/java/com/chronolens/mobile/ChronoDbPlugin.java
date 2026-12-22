package com.chronolens.mobile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ChronoDb")
public class ChronoDbPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean colorsRefreshed = false;

    @PluginMethod
    public void loadMeta(PluginCall call) {
        executor.execute(() -> {
            try {
                ChronoDbHelper helper = ChronoDbHelper.getInstance(getContext());
                if (!colorsRefreshed) {
                    colorsRefreshed = true;
                    helper.refreshInstalledAppColors(getContext());
                }
                JSObject meta = helper.loadMetaAsJSObject();
                call.resolve(meta);
            } catch (Exception e) {
                call.reject("DB meta load failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void loadActivitiesChunk(PluginCall call) {
        int offset = call.getInt("offset", 0);
        int limit = call.getInt("limit", 8000);
        executor.execute(() -> {
            try {
                JSObject chunk = ChronoDbHelper.getInstance(getContext()).loadActivitiesChunk(offset, limit);
                call.resolve(chunk);
            } catch (Exception e) {
                call.reject("DB chunk load failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void loadAllData(PluginCall call) {
        executor.execute(() -> {
            try {
                ChronoDbHelper helper = ChronoDbHelper.getInstance(getContext());
                if (!colorsRefreshed) {
                    colorsRefreshed = true;
                    helper.refreshInstalledAppColors(getContext());
                }
                JSObject data = helper.loadAllAsJSObject();
                call.resolve(data);
            } catch (Exception e) {
                call.reject("DB load failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void upsertActivities(PluginCall call) {
        JSArray arr = call.getArray("intervals");
        executor.execute(() -> {
            try {
                int count = arr != null
                    ? ChronoDbHelper.getInstance(getContext()).upsertActivities(arr)
                    : 0;
                JSObject ret = new JSObject();
                ret.put("inserted", count);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("DB upsert failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void importDeviceDayBundle(PluginCall call) {
        String bundleJson = call.getString("bundleJson", "");
        executor.execute(() -> {
            try {
                int count = ChronoDbHelper.getInstance(getContext()).importDeviceDayBundle(bundleJson);
                JSObject ret = new JSObject();
                ret.put("imported", count);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Bundle import failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void importDeviceArchiveBundle(PluginCall call) {
        String bundleJson = call.getString("bundleJson", "");
        executor.execute(() -> {
            try {
                int count = ChronoDbHelper.getInstance(getContext()).importDeviceArchiveBundle(bundleJson);
                JSObject ret = new JSObject();
                ret.put("imported", count);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Archive import failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void createTagBlock(PluginCall call) {
        JSObject block = call.getObject("block");
        executor.execute(() -> {
            try {
                long id = ChronoDbHelper.getInstance(getContext()).createTagBlock(block);
                JSObject ret = new JSObject();
                ret.put("id", id);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Create tag block failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void updateTagBlock(PluginCall call) {
        JSObject block = call.getObject("block");
        executor.execute(() -> {
            try {
                ChronoDbHelper.getInstance(getContext()).updateTagBlock(block);
                call.resolve();
            } catch (Exception e) {
                call.reject("Update tag block failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteActivity(PluginCall call) {
        long id = call.getLong("id", -1L);
        executor.execute(() -> {
            try {
                if (id > 0) ChronoDbHelper.getInstance(getContext()).deleteActivity(id);
                call.resolve();
            } catch (Exception e) {
                call.reject("Delete activity failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void confirmAllAiTags(PluginCall call) {
        long s = call.getLong("dayStartTs", 0L);
        long e = call.getLong("dayEndTs", 0L);
        executor.execute(() -> {
            try {
                ChronoDbHelper.getInstance(getContext()).confirmAllAiTags(s, e);
                call.resolve();
            } catch (Exception ex) {
                call.reject(ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void discardAllAiTags(PluginCall call) {
        long s = call.getLong("dayStartTs", 0L);
        long e = call.getLong("dayEndTs", 0L);
        executor.execute(() -> {
            try {
                ChronoDbHelper.getInstance(getContext()).discardAllAiTags(s, e);
                call.resolve();
            } catch (Exception ex) {
                call.reject(ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveTag(PluginCall call) {
        JSObject tag = call.getObject("tag");
        executor.execute(() -> {
            try {
                long id = ChronoDbHelper.getInstance(getContext()).saveTag(tag);
                JSObject ret = new JSObject();
                ret.put("id", id);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteTag(PluginCall call) {
        long id = call.getLong("id", -1L);
        executor.execute(() -> {
            try {
                if (id > 0) ChronoDbHelper.getInstance(getContext()).deleteTag(id);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveRule(PluginCall call) {
        JSObject rule = call.getObject("rule");
        executor.execute(() -> {
            try {
                long id = ChronoDbHelper.getInstance(getContext()).saveRule(rule);
                JSObject ret = new JSObject();
                ret.put("id", id);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteRule(PluginCall call) {
        long id = call.getLong("id", -1L);
        executor.execute(() -> {
            try {
                if (id > 0) ChronoDbHelper.getInstance(getContext()).deleteRule(id);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void importTagsRules(PluginCall call) {
        String json = call.getString("bundleJson", "{}");
        executor.execute(() -> {
            try {
                ChronoDbHelper.getInstance(getContext()).importTagsRules(json);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void upsertDevice(PluginCall call) {
        JSObject device = call.getObject("device");
        executor.execute(() -> {
            try {
                ChronoDbHelper.getInstance(getContext()).upsertDevice(device);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }
}
