import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

/**
 * PaintERP Mobile Environment & API Configuration
 *
 * Fully dynamic and environment-aware:
 * 1. Android Emulator: http://10.0.2.2:5000/api/v1
 * 2. Physical Android with USB ADB Reverse: http://127.0.0.1:5000/api/v1 (selected only when verified active)
 * 3. Physical Android over Wi-Fi: Dynamically extracted Metro IP or user-configured PC LAN IP
 * 4. Web Admin: http://localhost:5000/api/v1
 * 5. Production: https://api.naturetreepaints.com/api/v1 (HTTPS only)
 */

export const STORAGE_KEY_DEV_LAN_IP = '@painterp_dev_lan_ip';
export const DEFAULT_DEV_PORT = 5000;
export const API_PREFIX = '/api/v1';
// Non-secret Firebase Web OAuth Client ID for Nature Tree Mall Google Sign-In
export const GOOGLE_WEB_CLIENT_ID =
  '1000379568099-1hlrrrpimpc1nfg6t9rf3ev14m9ivpeo.apps.googleusercontent.com';

// Default fallback PC LAN IP if no dynamic IP is discovered (can be modified or configured in-app)
export const DEFAULT_DEV_LAN_IP = '192.168.1.8';

let runtimeConfiguredLanIp = null;

export const ENV_CONFIG = {
  // Target environment mode: 'development' | 'production'
  MODE: (typeof __DEV__ !== 'undefined' ? __DEV__ : true) ? 'development' : 'development',

  DEVELOPMENT: {
    PORT: DEFAULT_DEV_PORT,
    API_PREFIX,
    DEFAULT_PC_LAN_IP: DEFAULT_DEV_LAN_IP,
    get PC_LAN_IP() {
      return runtimeConfiguredLanIp || DEFAULT_DEV_LAN_IP;
    },
    EMULATOR_BASE_URL: `http://10.0.2.2:${DEFAULT_DEV_PORT}${API_PREFIX}`,
    USB_REVERSE_BASE_URL: `http://127.0.0.1:${DEFAULT_DEV_PORT}${API_PREFIX}`,
    get LAN_BASE_URL() {
      return `http://${this.PC_LAN_IP}:${this.PORT}${this.API_PREFIX}`;
    },
    IOS_SIMULATOR_BASE_URL: `http://localhost:${DEFAULT_DEV_PORT}${API_PREFIX}`,
  },

  PRODUCTION: {
    API_BASE_URL: 'https://api.naturetreepaints.com/api/v1',
    USE_HTTPS: true,
  },

  WEB_ADMIN: {
    DEV_BASE_URL: `http://localhost:${DEFAULT_DEV_PORT}${API_PREFIX}`,
    PROD_BASE_URL: 'https://api.naturetreepaints.com/api/v1',
  },
};

export const isDevMode = () => ENV_CONFIG.MODE === 'development';
export const isProdMode = () => ENV_CONFIG.MODE === 'production';

/**
 * Get the active development LAN IP (runtime custom -> stored -> default)
 */
export function getConfiguredLanIp() {
  return runtimeConfiguredLanIp || DEFAULT_DEV_LAN_IP;
}

/**
 * Update the active development LAN IP and persist to AsyncStorage
 */
export async function setConfiguredLanIp(newIp) {
  const cleanIp = String(newIp || '').trim();
  if (cleanIp) {
    runtimeConfiguredLanIp = cleanIp;
    try {
      await AsyncStorage.setItem(STORAGE_KEY_DEV_LAN_IP, cleanIp);
    } catch {}
  } else {
    runtimeConfiguredLanIp = null;
    try {
      await AsyncStorage.removeItem(STORAGE_KEY_DEV_LAN_IP);
    } catch {}
  }
}

/**
 * Load persisted custom LAN IP on startup
 */
export async function loadPersistedLanIp() {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY_DEV_LAN_IP);
    if (saved && saved.trim()) {
      runtimeConfiguredLanIp = saved.trim();
      return runtimeConfiguredLanIp;
    }
  } catch {}
  return DEFAULT_DEV_LAN_IP;
}

/**
 * Dynamically extract the Metro host IP from NativeModules if running via Metro bundler
 */
export function getMetroDevHost() {
  const scriptURL = NativeModules.SourceCode?.scriptURL;
  if (!scriptURL) return null;
  const address = scriptURL.split('://')[1]?.split('/')[0];
  const host = address?.split(':')[0];
  if (
    host &&
    host !== 'localhost' &&
    host !== '127.0.0.1' &&
    host !== '10.0.2.2' &&
    !host.includes(':')
  ) {
    return host;
  }
  return null;
}
