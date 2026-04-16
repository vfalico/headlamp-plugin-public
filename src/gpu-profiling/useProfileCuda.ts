import { useCallback, useMemo, useRef, useState } from 'react';
import { useGadgetConn } from '../gadgets/conn';
import { FlameNode, IGProfileEntry, summarizeProfile, transformToFlamegraph } from './flamegraphTransform';

type Status = 'idle' | 'profiling' | 'processing' | 'ready' | 'error';

interface ProfileState {
  status: Status;
  elapsed: number;
  error: string;
  rawEntries: IGProfileEntry[];
  flamegraph: FlameNode | null;
  summary: ReturnType<typeof summarizeProfile>;
}

const emptySummary = summarizeProfile([]);

export function useProfileCuda(nodeName: string | null, pods: any[] | null) {
  const ig = useGadgetConn(nodeName, pods || []);
  const [state, setState] = useState<ProfileState>({
    status: 'idle',
    elapsed: 0,
    error: '',
    rawEntries: [],
    flamegraph: null,
    summary: emptySummary,
  });

  const timerRef = useRef<any>(null);
  const stopTimerRef = useRef<any>(null);
  const gadgetRef = useRef<any>(null);
  const bufferRef = useRef<IGProfileEntry[]>([]);

  const reset = useCallback(() => {
    bufferRef.current = [];
    setState({
      status: 'idle',
      elapsed: 0,
      error: '',
      rawEntries: [],
      flamegraph: null,
      summary: emptySummary,
    });
  }, []);

  const stopProfiling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (gadgetRef.current?.stop) {
      gadgetRef.current.stop();
    }
  }, []);

  const startProfiling = useCallback(
    (durationSeconds: number) => {
      if (!ig) {
        setState(prev => ({ ...prev, status: 'error', error: 'IG connection is not ready for this node' }));
        return;
      }

      const startedAt = Date.now();
      bufferRef.current = [];
      setState({
        status: 'profiling',
        elapsed: 0,
        error: '',
        rawEntries: [],
        flamegraph: null,
        summary: emptySummary,
      });

      timerRef.current = setInterval(() => {
        const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        setState(prev => ({ ...prev, elapsed }));
      }, 1000);

      const onDone = () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }

        setState(prev => ({ ...prev, status: 'processing' }));

        const entries = bufferRef.current;
        const flamegraph = transformToFlamegraph(entries);
        const summary = summarizeProfile(entries);

        setState(prev => ({
          ...prev,
          status: 'ready',
          rawEntries: entries,
          flamegraph,
          summary,
          elapsed: durationSeconds,
        }));
      };

      gadgetRef.current = ig.runGadget(
        {
          version: 1,
          imageName: 'ghcr.io/inspektor-gadget/gadget/profile_cuda:latest',
          paramValues: {
            timeout: String(durationSeconds),
          },
        },
        {
          onReady: () => {
            setState(prev => ({ ...prev, status: 'profiling' }));
          },
          onData: (_dsID: string, dataFromGadget: any) => {
            const payload = Array.isArray(dataFromGadget) ? dataFromGadget : [dataFromGadget];
            payload.forEach((entry: any) => {
              bufferRef.current.push({ ...entry, __raw: entry });
            });
          },
          onDone,
          onGadgetInfo: () => {},
          onError: (err: any) => {
            if (timerRef.current) {
              clearInterval(timerRef.current);
              timerRef.current = null;
            }
            setState(prev => ({
              ...prev,
              status: 'error',
              error: String(err?.message || err || 'profile_cuda failed'),
            }));
          },
        },
        (err: any) => {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          setState(prev => ({
            ...prev,
            status: 'error',
            error: String(err?.message || err || 'runGadget setup failed'),
          }));
        }
      );

      stopTimerRef.current = setTimeout(() => {
        if (gadgetRef.current?.stop) {
          gadgetRef.current.stop();
        }
      }, durationSeconds * 1000 + 1000);
    },
    [ig]
  );

  const isConnected = useMemo(() => Boolean(ig), [ig]);

  return {
    ...state,
    isConnected,
    startProfiling,
    stopProfiling,
    reset,
  };
}
