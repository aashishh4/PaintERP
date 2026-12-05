import axios from 'axios';
import {
  API_BASE_URL,
  getActiveBaseUrl,
  getCandidateEndpoints,
  getConnectionInfo,
  isAndroidEmulator,
  setActiveBaseUrl,
} from '../config/api';
import { getConfiguredLanIp, isProdMode } from '../config/env';

export const apiClient = axios.create({
  baseURL: getActiveBaseUrl() || API_BASE_URL || undefined,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/**
 * Actively probe candidate endpoints for backend health (GET /health or /api/v1/health)
 * Ensures:
 * 1. Android Emulator tests http://10.0.2.2:5000/api/v1
 * 2. Physical Android with USB ADB reverse tests http://127.0.0.1:5000/api/v1 (selected ONLY if verified reachable)
 * 3. Physical Android over Wi-Fi tests dynamic Metro host or configured PC LAN IP: http://<PC_LAN_IP>:5000/api/v1
 * 4. Production uses https://api.naturetreepaints.com/api/v1 (HTTPS)
 *
 * Never silently falls back to 127.0.0.1 without successful verification.
 */
export { getActiveBaseUrl } from '../config/api';

export async function verifyBackendHealth() {
  const candidates = getCandidateEndpoints();
  console.log(
    '[ApiClient] Probing candidate endpoints for backend reachability:',
    candidates.map(c => `${c.type}: ${c.url}`),
  );

  // Fast pre-check of current activeBaseUrl if established
  const activeUrl = getActiveBaseUrl();
  if (activeUrl) {
    try {
      const probeClient = axios.create({ timeout: 1500, headers: { Accept: 'application/json' } });
      const res = await probeClient.get(`${activeUrl}/health`);
      if (res.status === 200 && (res.data?.success || res.data?.status === 'online')) {
        apiClient.defaults.baseURL = activeUrl;
        return {
          connected: true,
          baseURL: activeUrl,
          endpointType: 'ACTIVE_CACHED',
          label: activeUrl,
          message: res.data?.message || 'PaintERP API service is online',
        };
      }
    } catch {
      // Current activeUrl failed, fall through to full candidate probe
    }
  }

  // Probe all candidates concurrently with 2500ms timeout
  const probePromises = candidates.map(async candidate => {
    const probeUrl = `${candidate.url}/health`;
    try {
      const probeClient = axios.create({
        timeout: 2500,
        headers: { Accept: 'application/json' },
      });
      const res = await probeClient.get(probeUrl);
      if (res.status === 200 && (res.data?.success || res.data?.status === 'online')) {
        return { ok: true, candidate, data: res.data };
      }
      return { ok: false, candidate, error: `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, candidate, error: err.message || 'Network Error' };
    }
  });

  const probeResults = await Promise.all(probePromises);

  // Pick the first successful candidate based on defined candidate priority
  const successful = probeResults.find(r => r.ok);
  if (successful) {
    const { candidate, data } = successful;
    console.log(
      `[ApiClient] Connected successfully to backend via [${candidate.type}]: ${candidate.url}`,
    );
    setActiveBaseUrl(candidate.url, candidate.type);
    apiClient.defaults.baseURL = candidate.url;
    return {
      connected: true,
      baseURL: candidate.url,
      endpointType: candidate.type,
      label: candidate.label,
      message: data?.message || 'PaintERP API service is online',
    };
  }

  // If no candidate endpoint succeeded, compile diagnostic feedback
  const testedResults = probeResults.map(r => ({
    url: r.candidate.url,
    type: r.candidate.type,
    error: r.error,
  }));

  console.warn(
    '[ApiClient] All candidate endpoint probes failed:',
    testedResults.map(t => `${t.type} (${t.url}): ${t.error}`),
  );

  let diagnostics = '';
  if (isAndroidEmulator()) {
    diagnostics =
      'Android Emulator cannot reach backend at http://10.0.2.2:5000/api/v1. Ensure Express server is running on 0.0.0.0:5000.';
  } else if (!isProdMode()) {
    const lanIp = getConfiguredLanIp();
    diagnostics =
      `Cannot connect to PaintERP backend server.\n` +
      `Tested candidates: USB ADB Reverse (127.0.0.1:5000) and Wi-Fi (${lanIp}:5000).\n\n` +
      `• USB Connection: Run "adb reverse tcp:5000 tcp:5000" in PC terminal.\n` +
      `• Wi-Fi Connection: Verify PC LAN IP is ${lanIp} and Windows Firewall allows port 5000.`;
  } else {
    diagnostics = 'Production server at https://api.naturetreepaints.com is unreachable. Check internet connection.';
  }

  return {
    connected: false,
    baseURL: null,
    testedResults,
    message: diagnostics,
  };
}

/**
 * Manually test a specific base URL
 */
export async function testSpecificEndpoint(baseUrl) {
  const cleanUrl = String(baseUrl || '').replace(/\/+$/, '');
  const probeUrl = cleanUrl.endsWith('/api/v1') ? `${cleanUrl}/health` : `${cleanUrl}/api/v1/health`;

  try {
    const probeClient = axios.create({
      timeout: 3000,
      headers: { Accept: 'application/json' },
    });
    const res = await probeClient.get(probeUrl);
    if (res.status === 200 && (res.data?.success || res.data?.status === 'online')) {
      const activeUrl = cleanUrl.endsWith('/api/v1') ? cleanUrl : `${cleanUrl}/api/v1`;
      setActiveBaseUrl(activeUrl, 'CUSTOM_MANUAL');
      apiClient.defaults.baseURL = activeUrl;
      return {
        connected: true,
        baseURL: activeUrl,
        message: res.data?.message || 'PaintERP API service is online',
      };
    }
    return {
      connected: false,
      message: `Server returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      connected: false,
      message: err.message || 'Connection failed',
    };
  }
}

// Request interceptor: ensure active verified baseURL, attach Authorization, and clean Content-Type for FormData
apiClient.interceptors.request.use(async config => {
  let currentBase = getActiveBaseUrl();

  // If running in development and active baseURL is not yet established, probe candidate endpoints
  if (!currentBase && !isProdMode()) {
    const health = await verifyBackendHealth();
    if (health.connected) {
      currentBase = health.baseURL;
    }
  }

  if (currentBase) {
    config.baseURL = currentBase;
  }

  // Ensure default Authorization header is attached if present in defaults
  if (
    !config.headers.Authorization &&
    !config.headers.authorization &&
    apiClient.defaults.headers.common?.Authorization
  ) {
    config.headers.Authorization = apiClient.defaults.headers.common.Authorization;
  }

  // Diagnostic log (never logs passwords or tokens)
  console.log(`[ApiClient] -> ${config.method?.toUpperCase()} ${config.baseURL || ''}${config.url}`);

  if (
    config.data &&
    (config.data instanceof FormData ||
      typeof config.data.getParts === 'function' ||
      (typeof config.data === 'object' && config.data._parts))
  ) {
    if (config.headers) {
      delete config.headers['Content-Type'];
      delete config.headers['content-type'];
    }
  }
  return config;
});

// Response interceptor: handle token expiration and automatic network candidate fallback
apiClient.interceptors.response.use(
  response => {
    console.log(
      `[ApiClient] <- ${response.status} ${response.config.method?.toUpperCase()} ${response.config.url}`,
    );
    return response;
  },
  async error => {
    const originalRequest = error.config;
    const isLoginEndpoint = originalRequest?.url?.includes('/auth/login');

    const status = error.response?.status;
    const backendMessage = String(error.response?.data?.message || '');
    const isAccountRevoked403 =
      status === 403 &&
      /blocked|deactivated|inactive|suspended|not found/i.test(backendMessage) &&
      !/password change required/i.test(backendMessage);

    // Trigger unauthorized sign out ONLY for expired/revoked authenticated sessions, not login errors
    if ((status === 401 || isAccountRevoked403) && unauthorizedHandler && !isLoginEndpoint) {
      await unauthorizedHandler();
    }

    // Auto-probe candidate endpoints if network connection failed
    const isNetworkError =
      error.code === 'ERR_NETWORK' ||
      error.code === 'ECONNREFUSED' ||
      error.message?.includes('Network Error') ||
      !error.response;

    if (isNetworkError && originalRequest && !originalRequest._retriedWithFallback) {
      originalRequest._retriedWithFallback = true;
      console.log('[ApiClient] Network error detected. Probing alternative candidate endpoints...');
      const health = await verifyBackendHealth();
      if (health.connected) {
        console.log(`[ApiClient] Retrying request with verified working endpoint: ${health.baseURL}`);
        originalRequest.baseURL = health.baseURL;
        return apiClient(originalRequest);
      }
    }

    // Capture actionable error feedback
    let message = error.response?.data?.message;
    if (!message) {
      if (error.response?.status) {
        message = `Server error HTTP ${error.response.status}: ${error.response.statusText || 'Error'}`;
      } else if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        message = 'Request timed out connecting to PaintERP server. Check server status and network.';
      } else if (isNetworkError) {
        const connInfo = getConnectionInfo();
        const activeUrl = connInfo.activeBaseUrl || 'unresolved';
        if (connInfo.isEmulator) {
          message = `Network Error (${activeUrl}). Android Emulator cannot reach 10.0.2.2:5000. Verify Express server is listening on 0.0.0.0:5000.`;
        } else {
          message =
            `Network Error (${activeUrl}). Cannot reach PaintERP backend.\n` +
            '• USB: Run "adb reverse tcp:5000 tcp:5000" in PC terminal.\n' +
            `• Wi-Fi: Connect phone to PC LAN (${connInfo.configuredLanIp}:5000).`;
        }
      } else {
        message = error.message || 'An unexpected network error occurred.';
      }
    }

    console.warn('[ApiClient] Request Error:', {
      url: originalRequest?.url,
      method: originalRequest?.method?.toUpperCase(),
      code: error.code,
      message,
      status: error.response?.status,
      backendError: error.response?.data?.message,
    });

    const formattedError = new Error(message);
    formattedError.status = error.response?.status ?? null;
    formattedError.code = error.code ?? null;
    formattedError.response = error.response ?? null;
    formattedError.isNetworkError = Boolean(isNetworkError);

    return Promise.reject(formattedError);
  },
);
