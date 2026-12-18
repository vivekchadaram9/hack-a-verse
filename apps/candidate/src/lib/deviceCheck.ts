import type { AssessmentType, DeviceInfo } from '@signalbench/contracts';
import { API_BASE_URL } from './api';

export interface BrowserCompatibilityResult {
  supported: boolean;
  browserName: string;
  browserVersion: string;
  osName: string;
  viewportOk: boolean;
  viewportWidth: number;
  viewportHeight: number;
  storageAvailable: boolean;
  javascriptEnabled: boolean;
  issues: string[];
}

export interface NetworkProbeResult {
  status: 'OPTIMAL' | 'FAIR' | 'UNSTABLE' | 'FAILED';
  latencyMs: number;
  probes: number[];
  uploadOk: boolean;
  websocketSupported: boolean;
  message: string;
}

interface NavigatorUAData {
  brands?: Array<{ brand: string; version: string }>;
  platform?: string;
  mobile?: boolean;
}

function parseBrowserFromNavigator(): {
  browserName: string;
  browserVersion: string;
  osName: string;
  isMobile: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { browserName: 'Unknown', browserVersion: '0', osName: 'Unknown', isMobile: false };
  }

  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  if (uaData?.brands && uaData.brands.length > 0) {
    const preferred =
      uaData.brands.find((b) => /Chrome|Edge|Chromium|Firefox|Safari/i.test(b.brand)) ??
      uaData.brands[0];
    return {
      browserName: preferred.brand,
      browserVersion: preferred.version,
      osName: uaData.platform || navigator.platform || 'Unknown',
      isMobile: Boolean(uaData.mobile),
    };
  }

  const ua = navigator.userAgent || '';
  let browserName = 'Modern Browser';
  let browserVersion = 'Unknown';
  if (ua.includes('Edg/')) {
    browserName = 'Microsoft Edge';
    browserVersion = ua.split('Edg/')[1]?.split(' ')[0] ?? 'Unknown';
  } else if (ua.includes('Chrome/')) {
    browserName = 'Google Chrome';
    browserVersion = ua.split('Chrome/')[1]?.split(' ')[0] ?? 'Unknown';
  } else if (ua.includes('Firefox/')) {
    browserName = 'Mozilla Firefox';
    browserVersion = ua.split('Firefox/')[1]?.split(' ')[0] ?? 'Unknown';
  } else if (ua.includes('Safari/') && ua.includes('Version/')) {
    browserName = 'Apple Safari';
    browserVersion = ua.split('Version/')[1]?.split(' ')[0] ?? 'Unknown';
  }

  const isMobile = /Mobi|Android|iPad|iPhone/i.test(ua);
  const osName = navigator.platform || 'Desktop';
  return { browserName, browserVersion, osName, isMobile };
}

export function getDeviceInfo(): DeviceInfo {
  const parsed = parseBrowserFromNavigator();
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const height = typeof window !== 'undefined' ? window.innerHeight : 800;

  return {
    browser_name: parsed.browserName,
    browser_version: parsed.browserVersion,
    os_name: parsed.osName,
    viewport_width: width,
    viewport_height: height,
    is_mobile_or_tablet: parsed.isMobile || width < 1024,
    user_agent_summary: `${parsed.browserName}/${parsed.browserVersion} (${parsed.osName})`,
  };
}

export function checkBrowserCompatibility(
  assessmentType: AssessmentType
): BrowserCompatibilityResult {
  const info = getDeviceInfo();
  const issues: string[] = [];

  let storageAvailable = false;
  if (typeof window !== 'undefined') {
    try {
      const k = '__sb_storage_probe__';
      window.sessionStorage.setItem(k, '1');
      window.sessionStorage.removeItem(k);
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      storageAvailable = true;
    } catch {
      issues.push('Browser storage (sessionStorage / localStorage) is blocked.');
    }
  }

  const requiresDesktop = assessmentType === 'CODING' || assessmentType === 'COMBINED';
  const viewportOk = requiresDesktop ? info.viewport_width >= 1024 : info.viewport_width >= 320;
  if (!viewportOk) {
    issues.push(
      `Desktop screen width (>= 1024px) is required for coding assessments. Current width: ${info.viewport_width}px.`
    );
  }

  const hasMediaDevices =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices !== 'undefined';

  if (requiresDesktop && !hasMediaDevices) {
    // Only advisory unless screen share/camera is required
    issues.push('Browser mediaDevices API is unavailable in this context (requires HTTPS or localhost).');
  }

  return {
    supported: storageAvailable && (requiresDesktop ? viewportOk : true),
    browserName: info.browser_name,
    browserVersion: info.browser_version,
    osName: info.os_name,
    viewportOk,
    viewportWidth: info.viewport_width,
    viewportHeight: info.viewport_height,
    storageAvailable,
    javascriptEnabled: true,
    issues: issues.filter((i) => !i.includes('mediaDevices') || typeof window === 'undefined'),
  };
}

/**
 * Reuses an existing MediaStream if already live; otherwise enforces 3-tier front-camera fallback:
 * 1) facingMode: { exact: 'user' }
 * 2) facingMode: 'user'
 * 3) unconstrained video: true
 */
export async function checkMediaPermissions(
  options: { requireCamera: boolean; requireMic: boolean },
  existingStream: MediaStream | null
): Promise<{
  stream: MediaStream | null;
  cameraStatus: 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
  micStatus: 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
  errorMessage?: string;
}> {
  if (!options.requireCamera && !options.requireMic) {
    return {
      stream: existingStream,
      cameraStatus: 'NOT_REQUIRED',
      micStatus: 'NOT_REQUIRED',
    };
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      cameraStatus: options.requireCamera ? 'UNAVAILABLE' : 'NOT_REQUIRED',
      micStatus: options.requireMic ? 'UNAVAILABLE' : 'NOT_REQUIRED',
      errorMessage: 'Media devices API is unavailable in this browser context.',
    };
  }

  // Reuse active live tracks across route transitions
  if (existingStream) {
    const camLive =
      !options.requireCamera ||
      existingStream.getVideoTracks().some((t) => t.readyState === 'live');
    const micLive =
      !options.requireMic ||
      existingStream.getAudioTracks().some((t) => t.readyState === 'live');
    if (camLive && micLive) {
      return {
        stream: existingStream,
        cameraStatus: options.requireCamera ? 'PASSED' : 'NOT_REQUIRED',
        micStatus: options.requireMic ? 'PASSED' : 'NOT_REQUIRED',
      };
    }
  }

  const attempts: MediaStreamConstraints[] = options.requireCamera
    ? [
        { video: { facingMode: { exact: 'user' } }, audio: options.requireMic },
        { video: { facingMode: 'user' }, audio: options.requireMic },
        { video: true, audio: options.requireMic },
      ]
    : [{ video: false, audio: true }];

  let lastErr: Error | null = null;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const hasCam = stream.getVideoTracks().some((t) => t.readyState === 'live');
      const hasMic = stream.getAudioTracks().some((t) => t.readyState === 'live');
      return {
        stream,
        cameraStatus: options.requireCamera
          ? hasCam
            ? 'PASSED'
            : 'UNAVAILABLE'
          : 'NOT_REQUIRED',
        micStatus: options.requireMic ? (hasMic ? 'PASSED' : 'UNAVAILABLE') : 'NOT_REQUIRED',
      };
    } catch (err) {
      lastErr = err as Error;
    }
  }

  const denied =
    lastErr?.name === 'NotAllowedError' || lastErr?.name === 'PermissionDeniedError';
  return {
    stream: null,
    cameraStatus: options.requireCamera ? (denied ? 'DENIED' : 'UNAVAILABLE') : 'NOT_REQUIRED',
    micStatus: options.requireMic ? (denied ? 'DENIED' : 'UNAVAILABLE') : 'NOT_REQUIRED',
    errorMessage: denied
      ? 'Camera or microphone permission was denied. Allow access in your browser address bar and retry.'
      : lastErr?.message ?? 'No compatible camera or microphone device was detected.',
  };
}

export async function requestScreenShare(
  existingStream: MediaStream | null
): Promise<{
  stream: MediaStream | null;
  status: 'PASSED' | 'DENIED' | 'UNAVAILABLE';
  errorMessage?: string;
}> {
  if (existingStream && existingStream.getVideoTracks().some((t) => t.readyState === 'live')) {
    return { stream: existingStream, status: 'PASSED' };
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return {
      stream: null,
      status: 'UNAVAILABLE',
      errorMessage: 'Screen sharing (getDisplayMedia) is not supported in this browser.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      return {
        stream: null,
        status: 'UNAVAILABLE',
        errorMessage: 'Screen capture track did not become active.',
      };
    }
    return { stream, status: 'PASSED' };
  } catch (err) {
    const e = err as Error;
    const denied = e.name === 'NotAllowedError' || e.name === 'AbortError';
    return {
      stream: null,
      status: denied ? 'DENIED' : 'UNAVAILABLE',
      errorMessage: denied
        ? 'Screen-sharing permission was cancelled or denied. Please select a screen/window to share.'
        : e.message,
    };
  }
}

/**
 * Bandwidth-safe network readiness probe:
 * Runs 3 sequential 1-byte GET probes + 1 tiny POST upload echo + WebSocket API availability check.
 */
export async function runNetworkProbes(): Promise<NetworkProbeResult> {
  const probes: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    const start = performance.now();
    try {
      const res = await fetch(`${API_BASE_URL}/health/probe?size=1&t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        throw new Error(`Probe HTTP ${res.status}`);
      }
      await res.arrayBuffer();
      probes.push(Math.max(1, Math.round(performance.now() - start)));
    } catch {
      return {
        status: 'FAILED',
        latencyMs: 0,
        probes,
        uploadOk: false,
        websocketSupported: typeof WebSocket !== 'undefined',
        message: 'Unable to reach assessment API. Check your internet connection or VPN.',
      };
    }
  }

  let uploadOk = false;
  try {
    const upRes = await fetch(`${API_BASE_URL}/health/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ping: 1 }),
      signal: AbortSignal.timeout(5000),
    });
    uploadOk = upRes.ok;
  } catch {
    uploadOk = false;
  }

  const avg = Math.round(probes.reduce((a, b) => a + b, 0) / probes.length);
  const websocketSupported = typeof WebSocket !== 'undefined';

  if (avg < 150 && uploadOk) {
    return {
      status: 'OPTIMAL',
      latencyMs: avg,
      probes,
      uploadOk,
      websocketSupported,
      message: `Optimal connection (${avg}ms average latency).`,
    };
  }
  if (avg <= 400) {
    return {
      status: 'FAIR',
      latencyMs: avg,
      probes,
      uploadOk,
      websocketSupported,
      message: `Fair connection (${avg}ms latency). Autosave and retry queue are active.`,
    };
  }
  return {
    status: 'UNSTABLE',
    latencyMs: avg,
    probes,
    uploadOk,
    websocketSupported,
    message: `High latency detected (${avg}ms). You may continue; edits are saved locally and retried automatically.`,
  };
}
