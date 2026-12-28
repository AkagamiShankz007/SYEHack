import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kitaabband.app',
  appName: 'Kitaab Band',
  webDir: 'dist',
  server: {
    // Use https scheme in the WebView so secure APIs (mic, crypto.randomUUID) work natively.
    androidScheme: 'https',
  },
};

export default config;
