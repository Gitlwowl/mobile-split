import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
}

/**
 * スクロール領域内の拡大縮小を扱う。
 * - ボタン用の zoomTo（中心基準で表示位置を保つ）
 * - 2本指ピンチ（領域内だけで拡大縮小。ページ全体のズームは起こさない）
 */
export function useZoomable(zoom: number, setZoom: (z: number) => void) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const setZoomRef = useRef(setZoom);
  setZoomRef.current = setZoom;
  const anchor = useRef<{ vx: number; vy: number; cx: number; cy: number; ratio: number } | null>(null);

  const zoomTo = useCallback((z: number, clientX?: number, clientY?: number) => {
    const nz = clampZoom(z);
    const oz = zoomRef.current;
    const sc = scrollRef.current;
    if (nz === oz) return;
    if (sc) {
      const rect = sc.getBoundingClientRect();
      const vx = clientX == null ? sc.clientWidth / 2 : clientX - rect.left;
      const vy = clientY == null ? sc.clientHeight / 2 : clientY - rect.top;
      anchor.current = { vx, vy, cx: sc.scrollLeft + vx, cy: sc.scrollTop + vy, ratio: nz / oz };
    }
    setZoomRef.current(nz);
  }, []);

  // 拡大縮小後、基準点が同じ位置に見えるようにスクロール位置を補正
  useLayoutEffect(() => {
    const a = anchor.current;
    const sc = scrollRef.current;
    if (!a || !sc) return;
    anchor.current = null;
    sc.scrollLeft = Math.max(0, a.cx * a.ratio - a.vx);
    sc.scrollTop = Math.max(0, a.cy * a.ratio - a.vy);
  }, [zoom]);

  // ピンチ操作
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let active = false;
    let startDist = 1;
    let scale = 1;
    let mid = { x: 0, y: 0 };

    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      active = true;
      startDist = dist(e.touches);
      scale = 1;
      mid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
      const c = contentRef.current;
      if (c) {
        const r = c.getBoundingClientRect();
        c.style.transformOrigin = `${mid.x - r.left}px ${mid.y - r.top}px`;
        c.style.willChange = 'transform';
      }
      e.preventDefault();
    };
    const onMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 2) return;
      e.preventDefault();
      const z = zoomRef.current;
      scale = clampZoom((z * dist(e.touches)) / startDist) / z;
      const c = contentRef.current;
      if (c) c.style.transform = `scale(${scale})`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!active || e.touches.length >= 2) return;
      active = false;
      const c = contentRef.current;
      if (c) {
        c.style.transform = '';
        c.style.willChange = '';
      }
      if (Math.abs(scale - 1) > 0.02) zoomTo(zoomRef.current * scale, mid.x, mid.y);
    };
    const prevent = (e: Event) => e.preventDefault();

    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    // Safari 独自のジェスチャイベント（ページ全体のズームを防ぐ）
    el.addEventListener('gesturestart', prevent);
    el.addEventListener('gesturechange', prevent);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('gesturestart', prevent);
      el.removeEventListener('gesturechange', prevent);
    };
  }, [zoomTo]);

  return { scrollRef, contentRef, zoomTo };
}

/** 要素の幅を監視 */
export function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

