// Service Worker の登録とオフライン準備状況の管理
import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { PDF_WORKER_URL } from './pdf';

export type OfflineState = 'checking' | 'ready' | 'error' | 'unsupported';

export interface PwaStatus {
  state: OfflineState;
  detail: string;
  online: boolean;
  needRefresh: boolean;
}

let status: PwaStatus = {
  state: 'checking',
  detail: 'オフライン用データを準備しています',
  online: navigator.onLine,
  needRefresh: false,
};
const listeners = new Set<() => void>();

function set(p: Partial<PwaStatus>) {
  status = { ...status, ...p };
  listeners.forEach((l) => l());
}

export function usePwaStatus(): PwaStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | undefined;

/** 必要なファイルが実際にキャッシュされているか確認 */
export async function checkOfflineReady(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    set({
      state: 'unsupported',
      detail: window.isSecureContext
        ? 'このブラウザはオフライン機能に対応していません'
        : 'HTTPS で開いていないためオフライン機能は使えません（GitHub Pages などの https:// で開いてください）',
    });
    return;
  }
  if (import.meta.env.DEV) {
    set({ state: 'unsupported', detail: '開発サーバーではオフライン機能は無効です（build + preview で確認）' });
    return;
  }
  try {
    const targets = [new URL('index.html', document.baseURI).href, new URL(PDF_WORKER_URL, document.baseURI).href];
    const results = await Promise.all(targets.map((u) => caches.match(u, { ignoreSearch: true })));
    const active = registration?.active ?? (await navigator.serviceWorker.getRegistration())?.active;
    if (results.every(Boolean) && active) {
      set({ state: 'ready', detail: 'アプリ本体とPDF表示機能を端末に保存済みです。機内モードでも起動できます。' });
    } else if (status.state !== 'error') {
      set({ state: 'checking', detail: 'オフライン用データを準備しています（オンラインのまま少しお待ちください）' });
    }
  } catch (e) {
    set({ state: 'error', detail: `キャッシュを確認できませんでした：${e instanceof Error ? e.message : String(e)}` });
  }
}

export function initPwa(): void {
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));

  if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
    void checkOfflineReady();
    return;
  }

  updateSW = registerSW({
    immediate: true,
    onOfflineReady() {
      void checkOfflineReady();
    },
    onNeedRefresh() {
      set({ needRefresh: true });
    },
    onRegisteredSW(_url, r) {
      registration = r;
      const sw = r?.installing ?? r?.waiting;
      sw?.addEventListener('statechange', () => void checkOfflineReady());
      void checkOfflineReady();
      // 起動中にオンラインなら定期的に更新確認（1時間ごと）
      window.setInterval(() => {
        if (navigator.onLine) r?.update().catch(() => undefined);
      }, 60 * 60 * 1000);
    },
    onRegisterError(e) {
      set({
        state: 'error',
        detail: `オフライン機能の準備に失敗しました：${e instanceof Error ? e.message : String(e)}。オンラインで再読み込みしてください。`,
      });
    },
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => void checkOfflineReady());
  // 初回インストール完了の取りこぼし対策
  window.setTimeout(() => void checkOfflineReady(), 4000);
  window.setTimeout(() => void checkOfflineReady(), 15000);
}

export async function applyUpdate(): Promise<void> {
  await updateSW?.(true);
}

export async function retryOffline(): Promise<void> {
  try {
    await registration?.update();
  } catch {
    /* オフライン時など */
  }
  await checkOfflineReady();
}
