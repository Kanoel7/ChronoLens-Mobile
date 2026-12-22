import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.chronolens.mobile',
  appName: 'ChronoLens',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true, // Needed for direct local Wi-Fi LAN sync with Desktop PC
  },
  android: {
    backgroundColor: '#09090d',
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#09090d',
      overlaysWebView: false,
    },
  },
};

export default config;
