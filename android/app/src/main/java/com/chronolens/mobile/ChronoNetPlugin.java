package com.chronolens.mobile;

import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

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
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ChronoNet")
public class ChronoNetPlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Object oauthLock = new Object();
    private ServerSocket activeOAuthServer = null;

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

    private void closeQuietly(ServerSocket s) {
        if (s != null) {
            try { s.close(); } catch (Exception ignored) {}
        }
    }

    private void closeQuietly(Socket s) {
        if (s != null) {
            try { s.close(); } catch (Exception ignored) {}
        }
    }

    private void sendHttpResponse(Socket client, int status, String statusText, String contentType, String body) {
        try {
            byte[] bodyBytes = body.getBytes(StandardCharsets.UTF_8);
            String header = "HTTP/1.1 " + status + " " + statusText + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + bodyBytes.length + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Connection: close\r\n\r\n";
            OutputStream os = client.getOutputStream();
            os.write(header.getBytes(StandardCharsets.UTF_8));
            os.write(bodyBytes);
            os.flush();
        } catch (Exception ignored) {
        }
    }

    private void bringAppToFront() {
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                Intent back = new Intent(getContext(), MainActivity.class);
                back.addFlags(
                    Intent.FLAG_ACTIVITY_CLEAR_TOP |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP |
                    Intent.FLAG_ACTIVITY_NEW_TASK
                );
                getContext().startActivity(back);
            } catch (Exception ignored) {
            }
        }, 120);
    }

    @PluginMethod
    public void startLoopbackOAuth(PluginCall call) {
        String authUrl = call.getString("authUrl", "");
        int port = call.getInt("port", 43825);
        String callbackPath = call.getString("callbackPath", "/oauth/google");

        executor.execute(() -> {
            ServerSocket server;
            synchronized (oauthLock) {
                closeQuietly(activeOAuthServer);
                activeOAuthServer = null;
                try {
                    server = new ServerSocket();
                    server.setReuseAddress(true);
                    server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 16);
                    server.setSoTimeout(2000);
                    activeOAuthServer = server;
                } catch (Exception e) {
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    ret.put("error", "Не удалось открыть локальный порт OAuth (" + port + "): " + e.getMessage());
                    call.resolve(ret);
                    return;
                }
            }

            // Open authUrl in Chrome Custom Tab on UI thread
            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> {
                    try {
                        CustomTabsIntent tabs = new CustomTabsIntent.Builder()
                            .setShowTitle(true)
                            .build();
                        tabs.launchUrl(getActivity(), Uri.parse(authUrl));
                    } catch (Exception e) {
                        Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(fallback);
                    }
                });
            }

            final AtomicBoolean resolved = new AtomicBoolean(false);
            final long deadline = System.currentTimeMillis() + 180_000L;

            try {
                while (!resolved.get() && !server.isClosed() && System.currentTimeMillis() < deadline) {
                    final Socket client;
                    try {
                        client = server.accept();
                    } catch (SocketTimeoutException ste) {
                        continue;
                    } catch (Exception acceptErr) {
                        break;
                    }

                    // Handle EVERY accepted socket concurrently so Chrome's speculative preconnect
                    // sockets NEVER deadlock the real OAuth redirect socket!
                    executor.execute(() -> handleOAuthClient(client, server, callbackPath, resolved, call));
                }

                if (resolved.compareAndSet(false, true)) {
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    ret.put("error", "Время ожидания входа Google истекло. Попробуй ещё раз.");
                    call.resolve(ret);
                }
            } finally {
                synchronized (oauthLock) {
                    if (activeOAuthServer == server) {
                        activeOAuthServer = null;
                    }
                }
                closeQuietly(server);
            }
        });
    }

    private void handleOAuthClient(
        Socket client,
        ServerSocket server,
        String callbackPath,
        AtomicBoolean resolved,
        PluginCall call
    ) {
        try {
            client.setSoTimeout(4000);
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8)
            );
            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.trim().isEmpty()) {
                // Speculative preconnect socket that closed without sending a request
                return;
            }

            // Drain all HTTP headers cleanly so TCP never sends RST on close
            String headerLine;
            int guard = 0;
            while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty() && guard++ < 64) {
                // consume headers
            }

            String[] parts = requestLine.split(" ");
            String pathAndQuery = parts.length >= 2 ? parts[1] : "/";
            int qIdx = pathAndQuery.indexOf('?');
            String pathOnly = qIdx >= 0 ? pathAndQuery.substring(0, qIdx) : pathAndQuery;

            if (!pathOnly.equals(callbackPath)) {
                // Ignore /favicon.ico or unrelated browser probes without closing the OAuth server
                sendHttpResponse(client, 204, "No Content", "text/plain; charset=utf-8", "");
                return;
            }

            String code = null;
            String state = null;
            String error = null;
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

            boolean ok = code != null && !code.isEmpty();
            String html = "<!doctype html><html><head><meta charset='utf-8'>" +
                "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<title>ChronoLens</title></head>" +
                "<body style='background:#09090d;color:#f4f4f5;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;margin:0;padding:24px'>" +
                "<div style='max-width:340px'>" +
                "<h2 style='color:#818cf8;margin:0 0 10px'>ChronoLens</h2>" +
                "<p style='color:#d4d4d8;font-size:15px;line-height:1.5;margin:0 0 20px'>" +
                (ok ? "Авторизация успешна! Возвращаем тебя в приложение..." : "Вход отменён. Возвращайся в ChronoLens.") +
                "</p>" +
                "<a href='chronolens://oauth-done' style='display:inline-block;padding:12px 22px;border-radius:14px;background:#6366f1;color:#fff;font-weight:700;text-decoration:none;font-size:14px'>Вернуться в ChronoLens</a>" +
                "</div>" +
                "<script>setTimeout(function(){ window.location.replace('chronolens://oauth-done'); }, 80);</script>" +
                "</body></html>";

            sendHttpResponse(client, 200, "OK", "text/html; charset=utf-8", html);

            if (resolved.compareAndSet(false, true)) {
                JSObject ret = new JSObject();
                ret.put("ok", ok);
                if (code != null) ret.put("code", code);
                if (state != null) ret.put("state", state);
                if (error != null) ret.put("error", error);
                call.resolve(ret);
                bringAppToFront();
                closeQuietly(server);
            }
        } catch (Exception ignored) {
        } finally {
            closeQuietly(client);
        }
    }
}
