import { useEffect } from 'react';
import { getSocket } from '../services/socket';
import { useAppStore } from '../store';
import type { JobProgress, LogEntry } from '../types';

export function useSocket() {
  const { updateList, addLiveLog, setProgress, setSocketConnected, setProxyCheckRunning, setProxyCheckProgress } = useAppStore();

  useEffect(() => {
    const socket = getSocket();

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('progress', (data: JobProgress) => {
      setProgress(data.listId, data);
      updateList(data.listId, {
        stats: data.stats,
        processedCount: data.processed,
      });
    });

    socket.on('list:update', (data: { listId: string } & Record<string, unknown>) => {
      const { listId, ...rest } = data;
      updateList(listId, rest as never);
    });

    socket.on('log', (log: Omit<LogEntry, 'id'>) => {
      addLiveLog({ id: Math.random().toString(36).slice(2), ...log } as LogEntry);
    });

    socket.on('stage:complete', ({ listId }: { listId: string; stage: number }) => {
      updateList(listId, { progress: 100 } as never);
    });

    socket.on('proxy:check-progress', (data: { checked: number; total: number; done: boolean }) => {
      if (data.done) {
        setProxyCheckRunning(false);
        setProxyCheckProgress(null);
      } else {
        setProxyCheckRunning(true);
        setProxyCheckProgress({ checked: data.checked, total: data.total });
      }
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('progress');
      socket.off('list:update');
      socket.off('log');
      socket.off('stage:complete');
      socket.off('proxy:check-progress');
    };
  }, []);
}
