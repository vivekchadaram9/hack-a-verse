import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkBrowserCompatibility,
  checkMediaPermissions,
  requestScreenShare,
  runNetworkProbes,
} from '../src/lib/deviceCheck';

describe('Candidate Readiness Checks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles screen-share permission granted', async () => {
    const fakeTrack = { readyState: 'live', stop: vi.fn() } as unknown as MediaStreamTrack;
    const fakeStream = {
      getVideoTracks: () => [fakeTrack],
      getTracks: () => [fakeTrack],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getDisplayMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    const result = await requestScreenShare(null);
    expect(result.status).toBe('PASSED');
    expect(result.stream).toBe(fakeStream);
  });

  it('handles screen-share permission denied cleanly', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getDisplayMedia: vi.fn().mockRejectedValue(err),
      },
    });

    const result = await requestScreenShare(null);
    expect(result.status).toBe('DENIED');
    expect(result.stream).toBeNull();
    expect(result.errorMessage).toContain('denied');
  });

  it('reports camera unavailable when getUserMedia fails across fallback tiers', async () => {
    const err = new Error('Requested device not found');
    err.name = 'NotFoundError';
    const getUserMedia = vi.fn().mockRejectedValue(err);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const result = await checkMediaPermissions({ requireCamera: true, requireMic: false }, null);
    expect(getUserMedia).toHaveBeenCalledTimes(3); // 3-tier front camera fallback
    expect(result.cameraStatus).toBe('UNAVAILABLE');
    expect(result.micStatus).toBe('NOT_REQUIRED');
  });

  it('blocks narrow viewports for Coding while allowing Psychometric-only', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 480 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

    const codingCheck = checkBrowserCompatibility('CODING');
    expect(codingCheck.viewportOk).toBe(false);
    expect(codingCheck.supported).toBe(false);

    const psychCheck = checkBrowserCompatibility('PSYCHOMETRIC');
    expect(psychCheck.viewportOk).toBe(true);
    expect(psychCheck.supported).toBe(true);
  });

  it('reports network failure gracefully without throwing', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network offline'));
    const net = await runNetworkProbes();
    expect(net.status).toBe('FAILED');
    expect(net.uploadOk).toBe(false);
  });
});
