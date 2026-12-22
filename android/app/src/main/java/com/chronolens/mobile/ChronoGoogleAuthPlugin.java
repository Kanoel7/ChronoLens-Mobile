package com.chronolens.mobile;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.Scope;

import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ChronoGoogleAuth")
public class ChronoGoogleAuthPlugin extends Plugin {
    private static final List<Scope> DRIVE_SCOPES = Arrays.asList(
        new Scope("https://www.googleapis.com/auth/drive.file"),
        new Scope("https://www.googleapis.com/auth/userinfo.email")
    );

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<IntentSenderRequest> authLauncher;
    private PluginCall pendingCall;

    @Override
    public void load() {
        super.load();
        if (getActivity() != null) {
            authLauncher = getActivity().getActivityResultRegistry().register(
                "chronolens_google_drive_auth",
                new ActivityResultContracts.StartIntentSenderForResult(),
                this::handleAuthActivityResult
            );
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (authLauncher != null) {
            authLauncher.unregister();
            authLauncher = null;
        }
        super.handleOnDestroy();
    }

    private void handleAuthActivityResult(ActivityResult result) {
        PluginCall call = pendingCall;
        pendingCall = null;
        if (call == null) return;

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("cancelled", true);
            ret.put("error", "Вход через Google отменён.");
            call.resolve(ret);
            return;
        }

        try {
            Intent data = result.getData();
            AuthorizationResult authRes = Identity.getAuthorizationClient(getActivity())
                .getAuthorizationResultFromIntent(data);
            String token = authRes.getAccessToken();
            if (token != null && !token.isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("accessToken", token);
                call.resolve(ret);
            } else {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("error", "Google не вернул access token.");
                call.resolve(ret);
            }
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "Ошибка Google Authorization: " + e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        int status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(getContext());
        JSObject ret = new JSObject();
        ret.put("available", status == ConnectionResult.SUCCESS);
        ret.put("statusCode", status);
        call.resolve(ret);
    }

    @PluginMethod
    public void authorizeDrive(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "Activity недоступна.");
            call.resolve(ret);
            return;
        }

        int gms = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(getContext());
        if (gms != ConnectionResult.SUCCESS) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("unavailable", true);
            ret.put("error", "Google Play Services недоступны на этом устройстве.");
            call.resolve(ret);
            return;
        }

        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(DRIVE_SCOPES)
            .build();

        Identity.getAuthorizationClient(activity)
            .authorize(request)
            .addOnSuccessListener(authResult -> {
                if (authResult.hasResolution()) {
                    if (!interactive) {
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("needsInteractive", true);
                        ret.put("error", "Требуется повторный вход в Google.");
                        call.resolve(ret);
                        return;
                    }
                    PendingIntent pi = authResult.getPendingIntent();
                    if (pi == null || authLauncher == null) {
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("error", "Не удалось открыть окно выбора аккаунта Google.");
                        call.resolve(ret);
                        return;
                    }
                    pendingCall = call;
                    try {
                        IntentSenderRequest senderReq = new IntentSenderRequest.Builder(pi.getIntentSender()).build();
                        authLauncher.launch(senderReq);
                    } catch (Exception e) {
                        pendingCall = null;
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("error", "Не удалось запустить Google Sign-In: " + e.getMessage());
                        call.resolve(ret);
                    }
                } else {
                    String token = authResult.getAccessToken();
                    if (token != null && !token.isEmpty()) {
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        ret.put("accessToken", token);
                        call.resolve(ret);
                    } else {
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("error", "Google вернул пустой токен.");
                        call.resolve(ret);
                    }
                }
            })
            .addOnFailureListener(e -> {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("error", "Google Play Services auth error: " + e.getMessage());
                call.resolve(ret);
            });
    }

    @PluginMethod
    public void clearCachedToken(PluginCall call) {
        String token = call.getString("accessToken", "");
        if (token == null || token.isEmpty()) {
            call.resolve();
            return;
        }
        executor.execute(() -> {
            try {
                GoogleAuthUtil.clearToken(getContext(), token);
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }
}
