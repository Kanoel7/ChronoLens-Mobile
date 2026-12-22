package com.chronolens.mobile;

import android.content.Intent;
import android.net.Uri;

import androidx.browser.customtabs.CustomTabsIntent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ChronoNet")
public class ChronoNetPlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @PluginMethod
    public void request(PluginCall call) {
        String urlStr = call.getString("url", "");
        String method = call.getString("method", "GET");
        JSObject headers = call.getObject("headers");
        String body = call.getString("body", null);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(90000);
                if ("PATCH".equalsIgnoreCase(method)) {
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("X-HTTP-Method-Override", "PATCH");
                } else {
                    conn.setRequestMethod(method);
                }

                if (headers != null) {
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        conn.setRequestProperty(k, headers.optString(k, ""));
                    }
                }

                if (body != null && !"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                    conn.setDoOutput(true);
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(bytes);
                    }
                }

                int status = conn.getResponseCode();
                InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String respBody = "";
                if (is != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = is.read(buf)) != -1) {
                        baos.write(buf, 0, read);
                    }
                    respBody = baos.toString("UTF-8");
                    is.close();
                }

                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("body", respBody);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("HTTP request failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void startLoopbackOAuth(PluginCall call) {
        String authUrl = call.getString("authUrl", "");
        int port = call.getInt("port", 43825);
        String callbackPath = call.getString("callbackPath", "/oauth/google");

        executor.execute(() -> {
            ServerSocket server = null;
            try {
                server = new ServerSocket(port, 4, InetAddress.getByName("127.0.0.1"));
                server.setSoTimeout(180_000); // 3 minutes timeout

                // Open authUrl in Chrome Custom Tab on UI thread
                getActivity().runOnUiThread(() -> {
                    try {
                        CustomTabsIntent tabs = new CustomTabsIntent.Builder().build();
                        tabs.launchUrl(getActivity(), Uri.parse(authUrl));
                    } catch (Exception e) {
                        Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(fallback);
                    }
                });

                Socket client = server.accept();
                BufferedReader reader = new BufferedReader(
                    new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8)
                );
                String requestLine = reader.readLine();
                String code = null;
                String state = null;
                String error = null;

                if (requestLine != null && requestLine.contains(" ")) {
                    String pathAndQuery = requestLine.split(" ")[1];
                    int qIdx = pathAndQuery.indexOf('?');
                    if (qIdx >= 0) {
                        String query = pathAndQuery.substring(qIdx + 1);
                        for (String pair : query.split("&")) {
                            String[] kv = pair.split("=", 2);
                            if (kv.length == 2) {
                                String k = URLDecoder.decode(kv[0], "UTF-8");
                                String v = URLDecoder.decode(kv[1], "UTF-8");
                                if ("code".equals(k)) code = v;
                                else if ("state".equals(k)) state = v;
                                else if ("error".equals(k)) error = v;
                            }
                        }
                    }
                }

                String html = "<!doctype html><html><body style='background:#09090d;color:#f4f4f5;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;margin:0'>" +
                    "<div><h2 style='color:#818cf8'>ChronoLens</h2><p>" +
                    (code != null ? "Авторизация прошла успешно! Вернись в приложение ChronoLens." : "Авторизация отменена. Вернись в приложение.") +
                    "</p></div></body></html>";
                String httpResp = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n" + html;
                client.getOutputStream().write(httpResp.getBytes(StandardCharsets.UTF_8));
                client.getOutputStream().flush();
                client.close();

                JSObject ret = new JSObject();
                ret.put("ok", code != null);
                if (code != null) ret.put("code", code);
                if (state != null) ret.put("state", state);
                if (error != null) ret.put("error", error);
                call.resolve(ret);
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("error", "OAuth timeout or error (" + callbackPath + "): " + e.getMessage());
                call.resolve(ret);
            } finally {
                if (server != null) {
                    try { server.close(); } catch (Exception ignored) {}
                }
            }
        });
    }
}
