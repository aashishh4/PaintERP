import { Platform } from 'react-native';
import {
  API_PREFIX,
  DEFAULT_DEV_PORT,
  ENV_CONFIG,
  getConfiguredLanIp,
  getMetroDevHost,
  isProdMode,
  loadPersistedLanIp,
  setConfiguredLanIp,
} from './env';

// Load stored IP on app initialization
loadPersistedLanIp().catch(() => {});

/**
 * Accurately detect if running inside an Android Studio QEMU Virtual Device
 */
export function isAndroidEmulator() {
  if (Platform.OS !== 'android') return false;
  const c = Platform.constants || {};
  const brand = String(c.Brand || c.brand || '').toLowerCase();
  const fingerprint = String(c.Fingerprint || c.fingerprint || '').toLowerCase();
  const hardware = String(c.Hardware || c.hardware || '').toLowerCase();
  const model = String(c.Model || c.model || '').toLowerCase();
  const product = String(c.Product || c.product || '').toLowerCase();
  const manufacturer = String(c.Manufacturer || c.manufacturer || '').toLowerCase();

  return (
    brand === 'google' ||
    brand === 'generic' ||
    fingerprint.startsWith('generic') ||
    fingerprint.includes('vbox') ||
    fingerprint.includes('sdk_gphone') ||
    hardware.includes('goldfish') ||
    hardware.includes('ranchu') ||
    model.includes('google_sdk') ||
    model.includes('emulator') ||
    model.includes('sdk_gphone') ||
    model.includes('android sdk built for') ||
    manufacturer.includes('genymotion') ||
    product.includes('sdk') ||
    product.includes('sdk_gphone') ||
    product.includes('vbox86p')
  );
}

/**
 * Get ordered candidate endpoints based on platform and environment
 *
 * Requirements:
 * 1. Android Emulator: http://10.0.2.2:5000/api/v1
 * 2. Physical Android with USB ADB reverse: http://127.0.0.1:5000/api/v1 (active ONLY when adb reverse is verified)
 * 3. Physical Android over Wi-Fi: http://<PC_LAN_IP>:5000/api/v1 (dynamic / configurable)
 * 4. Production: https://api.naturetreepaints.com/api/v1 (HTTPS)
 */
export function getCandidateEndpoints() {
  if (isProdMode()) {
    return [
      {
        url: ENV_CONFIG.PRODUCTION.API_BASE_URL,
        type: 'PRODUCTION',
        label: 'Production API (HTTPS)',
        host: 'api.naturetreepaints.com',
      },
    ];
  }

  if (Platform.OS === 'android') {
    const isEmu = isAndroidEmulator();
    const metroHost = getMetroDevHost();
    const activeLanIp = getConfiguredLanIp();

    if (isEmu) {
      const candidates = [
        {
          url: ENV_CONFIG.DEVELOPMENT.EMULATOR_BASE_URL,
          type: 'EMULATOR',
          label: 'Android Emulator (10.0.2.2:5000)',
          host: '10.0.2.2',
        },
        {
          url: ENV_CONFIG.DEVELOPMENT.USB_REVERSE_BASE_URL,
          type: 'USB_REVERSE',
          label: 'USB ADB Reverse (127.0.0.1:5000)',
          host: '127.0.0.1',
        },
      ];
      if (activeLanIp && activeLanIp !== '127.0.0.1') {
        candidates.push({
          url: `http://${activeLanIp}:${DEFAULT_DEV_PORT}${API_PREFIX}`,
          type: 'LAN_WIFI',
          label: `Configured PC LAN Wi-Fi (${activeLanIp}:${DEFAULT_DEV_PORT})`,
          host: activeLanIp,
        });
      }
      return candidates;
    }

    // Physical Android Device candidates (prioritized):
    // 1. USB ADB Reverse: 127.0.0.1:5000 (Tested first; active only if adb reverse tcp:5000 tcp:5000 is active)
    const candidates = [
      {
        url: ENV_CONFIG.DEVELOPMENT.USB_REVERSE_BASE_URL,
        type: 'USB_REVERSE',
        label: 'USB ADB Reverse (127.0.0.1:5000)',
        host: '127.0.0.1',
      },
    ];

    // 2. Metro packager LAN IP if detected from scriptURL
    if (metroHost && metroHost !== activeLanIp && metroHost !== '127.0.0.1') {
      candidates.push({
        url: `http://${metroHost}:${DEFAULT_DEV_PORT}${API_PREFIX}`,
        type: 'LAN_METRO',
        label: `Metro Packager Wi-Fi (${metroHost}:${DEFAULT_DEV_PORT})`,
        host: metroHost,
      });
    }

    // 3. Configured Development LAN IP over Wi-Fi
    if (activeLanIp && activeLanIp !== '127.0.0.1') {
      candidates.push({
        url: `http://${activeLanIp}:${DEFAULT_DEV_PORT}${API_PREFIX}`,
        type: 'LAN_WIFI',
        label: `Configured PC LAN Wi-Fi (${activeLanIp}:${DEFAULT_DEV_PORT})`,
        host: activeLanIp,
      });
    }

    // 4. Fallback Emulator address (in case emulator fingerprint was not matched)
    candidates.push({
      url: ENV_CONFIG.DEVELOPMENT.EMULATOR_BASE_URL,
      type: 'EMULATOR',
      label: 'Android Emulator Fallback (10.0.2.2:5000)',
      host: '10.0.2.2',
    });

    return candidates;
  }

  // iOS Simulator / Devices
  const activeLan = getConfiguredLanIp();
  return [
    {
      url: ENV_CONFIG.DEVELOPMENT.IOS_SIMULATOR_BASE_URL,
      type: 'IOS_SIMULATOR',
      label: 'iOS Simulator (localhost:5000)',
      host: 'localhost',
    },
    {
      url: `http://${activeLan}:${DEFAULT_DEV_PORT}${API_PREFIX}`,
      type: 'LAN_WIFI',
      label: `iOS Device Wi-Fi (${activeLan}:5000)`,
      host: activeLan,
    },
  ];
}

function resolveInitialBaseUrl() {
  if (isProdMode()) {
    return ENV_CONFIG.PRODUCTION.API_BASE_URL;
  }
  if (Platform.OS === 'android') {
    if (isAndroidEmulator()) {
      return ENV_CONFIG.DEVELOPMENT.EMULATOR_BASE_URL;
    }
    // For physical Android, do not silently assume 127.0.0.1 works.
    // Return null initially so that health check resolves the actual working route (USB vs Wi-Fi).
    return null;
  }
  return ENV_CONFIG.DEVELOPMENT.IOS_SIMULATOR_BASE_URL;
}

// Runtime state for active connection
let activeBaseUrl = resolveInitialBaseUrl();
let activeEndpointType = isProdMode()
  ? 'PRODUCTION'
  : Platform.OS === 'android'
  ? isAndroidEmulator()
    ? 'EMULATOR'
    : 'UNVERIFIED'
  : 'SIMULATOR';
let isHealthVerified = isProdMode();

export function getActiveBaseUrl() {
  return activeBaseUrl;
}

export function setActiveBaseUrl(url, type = 'CUSTOM') {
  activeBaseUrl = url;
  activeEndpointType = type;
  isHealthVerified = true;
  API_BASE_URL = url || '';
  if (url) {
    try {
      const match = url.match(/https?:\/\/([^:/]+)/);
      if (match && match[1]) {
        API_HOST = match[1];
      }
    } catch {}
  }
}

export async function updateLanIp(newIp) {
  await setConfiguredLanIp(newIp);
  // Reset verification so next check probes the new IP
  isHealthVerified = false;
  activeBaseUrl = null;
}

export function getConnectionInfo() {
  return {
    activeBaseUrl,
    activeEndpointType,
    isHealthVerified,
    isEmulator: isAndroidEmulator(),
    isProduction: isProdMode(),
    configuredLanIp: getConfiguredLanIp(),
    detectedMetroHost: getMetroDevHost(),
  };
}

// Exported variables for backward compatibility
export let API_HOST = isAndroidEmulator() ? '10.0.2.2' : getConfiguredLanIp();
export let API_BASE_URL = activeBaseUrl || '';

export function setApiHost(newHost) {
  API_HOST = newHost;
  const newUrl = `http://${newHost}:${DEFAULT_DEV_PORT}${API_PREFIX}`;
  setActiveBaseUrl(newUrl, 'DYNAMIC_HOST');
}

export function getCandidateHosts() {
  return getCandidateEndpoints().map(e => e.host);
}
