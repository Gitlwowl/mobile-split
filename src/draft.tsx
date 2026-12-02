import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { describeError, kvGet, kvSet } from './db';
import { lsGet, lsSet } from './storage';
import { useToast } from './toast';

// 原稿は IndexedDB と localStorage の二重保存。新しい方を採用して復元する。
interface DraftRecord {
  text: string;
  updatedAt: number;
}

export type SaveStatus = 'loading' | 'saved' | 'pending' | 'error';

interface DraftApi {
  text: string;
  setText: (t: string) => void;
  status: SaveStatus;
  ready: boolean;
  flush: () => void;
}

const DraftContext = createContext<DraftApi | null>(null);

export function useDraft(): DraftApi {
  const v = useContext(DraftContext);
  if (!v) throw new Error('DraftProvider がありません');
  return v;
}

export function DraftProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const initial = useRef<DraftRecord>(lsGet<DraftRecord>('draft', { text: '', updatedAt: 0 }));
  const [text, setTextState] = useState(initial.current.text ?? '');
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [ready, setReady] = useState(false);
  const latest = useRef<DraftRecord>(initial.current);
  const dirty = useRef(false);
  const timer = useRef<number | null>(null);
  const errorShown = useRef(false);

  // IndexedDB 側の方が新しければそれを採用
  useEffect(() => {
    let cancelled = false;
    kvGet<DraftRecord>('draft')
      .then((rec) => {
        if (cancelled) return;
        if (rec && typeof rec.text === 'string' && rec.updatedAt > latest.current.updatedAt) {
          latest.current = rec;
          setTextState(rec.text);
          lsSet('draft', rec);
        }
        setStatus('saved');
      })
      .catch((e) => {
        if (cancelled) return;
        console.warn(e);
        setStatus('saved');
      })
      .finally(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (!dirty.current) return;
    dirty.current = false;
    const rec = latest.current;
    const okLs = lsSet('draft', rec);
    let okDb = true;
    try {
      await kvSet('draft', rec);
    } catch (e) {
      okDb = false;
      if (!errorShown.current) {
        errorShown.current = true;
        toast(
          okLs
            ? `原稿の保存（IndexedDB）に失敗しました。簡易保存は成功しています：${describeError(e)}`
            : `原稿を保存できませんでした。「原稿をコピー」でメモアプリに退避してください：${describeError(e)}`,
          'error',
        );
      }
    }
    if (latest.current === rec) setStatus(okLs || okDb ? 'saved' : 'error');
    if (okLs && okDb) errorShown.current = false;
  }, [toast]);

  const setText = useCallback(
    (t: string) => {
      setTextState(t);
      latest.current = { text: t, updatedAt: Date.now() };
      dirty.current = true;
      setStatus('pending');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), 500);
    },
    [save],
  );

  const flush = useCallback(() => {
    void save();
  }, [save]);

  // アプリが裏に回る・閉じられる時は即保存
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    window.addEventListener('blur', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('blur', flush);
    };
  }, [flush]);

  return (
    <DraftContext.Provider value={{ text, setText, status, ready, flush }}>{children}</DraftContext.Provider>
  );
}
