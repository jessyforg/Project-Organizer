import { contextBridge, ipcRenderer } from 'electron';
import { createApi } from './api';

contextBridge.exposeInMainWorld(
  'api',
  createApi((channel, payload) => ipcRenderer.invoke(channel, payload)),
);

const TASK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Events from the main process (ADR-0029), apart from `api` so it stays exactly the invoke
 * channels. Each listener gets checked values only, never the IPC event.
 */
contextBridge.exposeInMainWorld(
  'events',
  Object.freeze({
    /** A Windows notification was clicked: open its task. Returns the unsubscribe function. */
    onOpenTask(listener: (taskId: string) => void): () => void {
      const handler = (_event: unknown, taskId: unknown) => {
        if (typeof taskId === 'string' && TASK_ID.test(taskId)) listener(taskId);
      };
      ipcRenderer.on('app:openTask', handler);
      return () => ipcRenderer.removeListener('app:openTask', handler);
    },
  }),
);
