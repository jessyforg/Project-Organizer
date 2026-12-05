/// <reference types="vite/client" />
import type { Api } from '../preload/api';

declare global {
  interface Window {
    api: Api;
    /** Events from the main process; missing in component tests. */
    events?: { onOpenTask(listener: (taskId: string) => void): () => void };
  }
}

export {};
