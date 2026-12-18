'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { candidateApi } from './api';
import { checkMediaPermissions, requestScreenShare } from './deviceCheck';

interface MediaContextValue {
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  screenShareActive: boolean;
  cameraActive: boolean;
  micActive: boolean;
  recordingActive: boolean;
  recordedBytes: number;
  acquireCameraMic: (opts: { requireCamera: boolean; requireMic: boolean }) => Promise<{
    cameraStatus: 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
    micStatus: 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
    errorMessage?: string;
  }>;
  acquireScreenShare: () => Promise<{
    status: 'PASSED' | 'DENIED' | 'UNAVAILABLE';
    errorMessage?: string;
  }>;
  startSessionRecording: (jwt: string) => void;
  stopSessionRecording: () => Promise<void>;
  onScreenShareEnded: (cb: () => void) => () => void;
  onCameraEnded: (cb: () => void) => () => void;
  stopAllMedia: () => void;
}

const MediaContext = createContext<MediaContextValue | null>(null);

export function MediaProvider({ children }: { children: React.ReactNode }) {
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenShareActive, setScreenShareActive] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [recordingActive, setRecordingActive] = useState(false);
  const [recordedBytes, setRecordedBytes] = useState(0);

  const screenEndedListeners = useRef(new Set<() => void>());
  const cameraEndedListeners = useRef(new Set<() => void>());
  const recordersRef = useRef<Array<{ streamType: 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO'; recorder: MediaRecorder }>>([]);
  const uploadChainRef = useRef<Promise<void>>(Promise.resolve());
  const recordingStartMsRef = useRef<number>(0);

  const stopStream = (stream: MediaStream | null) => {
    if (!stream) return;
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore
      }
    });
  };

  const stopSessionRecording = useCallback(async () => {
    const active = recordersRef.current;
    recordersRef.current = [];
    setRecordingActive(false);

    await Promise.all(
      active.map(
        ({ recorder }) =>
          new Promise<void>((resolve) => {
            if (recorder.state === 'inactive') {
              resolve();
              return;
            }
            const done = () => resolve();
            recorder.addEventListener('stop', done, { once: true });
            try {
              recorder.requestData?.();
              recorder.stop();
            } catch {
              resolve();
            }
          })
      )
    );

    await uploadChainRef.current.catch(() => undefined);
  }, []);

  const stopAllMedia = useCallback(() => {
    void stopSessionRecording();
    setCameraStream((prev) => {
      stopStream(prev);
      return null;
    });
    setScreenStream((prev) => {
      stopStream(prev);
      return null;
    });
    setScreenShareActive(false);
    setCameraActive(false);
    setMicActive(false);
  }, [stopSessionRecording]);

  const startSessionRecording = useCallback(
    (jwt: string) => {
      if (typeof MediaRecorder === 'undefined' || recordersRef.current.length > 0) return;

      const pickMime = (hasVideo: boolean) => {
        const candidates = hasVideo
          ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
          : ['audio/webm;codecs=opus', 'audio/webm'];
        return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      };

      const startRecorderForStream = (
        streamType: 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO',
        stream: MediaStream,
        hasVideo: boolean
      ) => {
        try {
          const mime = pickMime(hasVideo);
          const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
          rec.addEventListener('dataavailable', (evt) => {
            if (!evt.data || evt.data.size === 0) return;
            const blob = evt.data;
            const elapsedSec = Math.max(
              1,
              Math.round((Date.now() - recordingStartMsRef.current) / 1000)
            );
            uploadChainRef.current = uploadChainRef.current
              .then(() => candidateApi.uploadRecordingChunk(jwt, streamType, blob, elapsedSec))
              .then(() => setRecordedBytes((prev) => prev + blob.size))
              .catch(() => undefined);
          });
          rec.start(5000);
          recordersRef.current.push({ streamType, recorder: rec });
        } catch {
          // Browser denied codec or stream ended
        }
      };

      recordingStartMsRef.current = Date.now();
      const audioTracks = cameraStream?.getAudioTracks().filter((t) => t.readyState === 'live') ?? [];
      const camTracks = cameraStream?.getVideoTracks().filter((t) => t.readyState === 'live') ?? [];
      const scrTracks = screenStream?.getVideoTracks().filter((t) => t.readyState === 'live') ?? [];

      if (scrTracks.length > 0) {
        const combinedScreen = new MediaStream([...scrTracks, ...audioTracks]);
        startRecorderForStream('SCREEN_MIC', combinedScreen, true);
      }
      if (camTracks.length > 0) {
        const camWithMic = new MediaStream([...camTracks, ...audioTracks]);
        startRecorderForStream('CAMERA_MIC', camWithMic, true);
      } else if (audioTracks.length > 0 && scrTracks.length === 0) {
        startRecorderForStream('AUDIO', new MediaStream(audioTracks), false);
      }

      if (recordersRef.current.length > 0) {
        setRecordingActive(true);
      }
    },
    [cameraStream, screenStream]
  );

  const acquireCameraMic = useCallback(
    async (opts: { requireCamera: boolean; requireMic: boolean }) => {
      const res = await checkMediaPermissions(opts, cameraStream);
      if (res.stream && res.stream !== cameraStream) {
        setCameraStream(res.stream);
        res.stream.getVideoTracks().forEach((track) => {
          track.addEventListener('ended', () => {
            setCameraActive(false);
            cameraEndedListeners.current.forEach((fn) => fn());
          });
        });
      }
      setCameraActive(res.cameraStatus === 'PASSED');
      setMicActive(res.micStatus === 'PASSED');
      return {
        cameraStatus: res.cameraStatus,
        micStatus: res.micStatus,
        errorMessage: res.errorMessage,
      };
    },
    [cameraStream]
  );

  const acquireScreenShare = useCallback(async () => {
    const res = await requestScreenShare(screenStream);
    if (res.stream && res.stream !== screenStream) {
      setScreenStream(res.stream);
      setScreenShareActive(true);
      res.stream.getVideoTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          setScreenShareActive(false);
          setScreenStream(null);
          screenEndedListeners.current.forEach((fn) => fn());
        });
      });
    } else if (res.status === 'PASSED') {
      setScreenShareActive(true);
    }
    return {
      status: res.status,
      errorMessage: res.errorMessage,
    };
  }, [screenStream]);

  const onScreenShareEnded = useCallback((cb: () => void) => {
    screenEndedListeners.current.add(cb);
    return () => {
      screenEndedListeners.current.delete(cb);
    };
  }, []);

  const onCameraEnded = useCallback((cb: () => void) => {
    cameraEndedListeners.current.add(cb);
    return () => {
      cameraEndedListeners.current.delete(cb);
    };
  }, []);

  useEffect(() => {
    return () => {
      // Cleanup on full app unmount
      stopStream(cameraStream);
      stopStream(screenStream);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <MediaContext.Provider
      value={{
        cameraStream,
        screenStream,
        screenShareActive,
        cameraActive,
        micActive,
        recordingActive,
        recordedBytes,
        acquireCameraMic,
        acquireScreenShare,
        startSessionRecording,
        stopSessionRecording,
        onScreenShareEnded,
        onCameraEnded,
        stopAllMedia,
      }}
    >
      {children}
    </MediaContext.Provider>
  );
}

export function useMediaContext(): MediaContextValue {
  const ctx = useContext(MediaContext);
  if (!ctx) {
    throw new Error('useMediaContext must be used inside MediaProvider');
  }
  return ctx;
}
