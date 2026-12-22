package com.chronolens.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ChronoUsagePlugin.class);
        registerPlugin(ChronoDbPlugin.class);
        registerPlugin(ChronoNetPlugin.class);
        registerPlugin(ChronoUpdaterPlugin.class);
        registerPlugin(ChronoGoogleAuthPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
