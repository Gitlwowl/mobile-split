import { lsGet, lsSet } from './storage';

export type ContentKind = 'pdf' | 'image' | 'draft';
export type SplitMode = 2 | 3;

export interface Layout {
  mode: SplitMode;
  kinds2: ContentKind[];
  kinds3: ContentKind[];
  ratios2: number[];
  ratios3: number[];
  /** 全画面表示中の領域インデックス（null なら分割表示） */
  fullscreen: number | null;
}

export const KIND_LABEL: Record<ContentKind, string> = {
  pdf: 'PDF',
  image: '写真',
  draft: '原稿',
};

export const DEFAULT_LAYOUT: Layout = {
  mode: 2,
  kinds2: ['pdf', 'draft'],
  kinds3: ['pdf', 'image', 'draft'],
  ratios2: [0.5, 0.5],
  ratios3: [0.34, 0.33, 0.33],
  fullscreen: null,
};

const KINDS: ContentKind[] = ['pdf', 'image', 'draft'];

function validRatios(r: unknown, n: number): r is number[] {
  return (
    Array.isArray(r) &&
    r.length === n &&
    r.every((x) => typeof x === 'number' && isFinite(x) && x > 0) &&
    Math.abs(r.reduce((a: number, b: number) => a + b, 0) - 1) < 0.01
  );
}

function validKinds(k: unknown, n: number): k is ContentKind[] {
  return Array.isArray(k) && k.length === n && k.every((x) => KINDS.includes(x as ContentKind));
}

export function loadLayout(): Layout {
  const raw = lsGet<Partial<Layout>>('layout', {});
  return {
    mode: raw.mode === 3 ? 3 : 2,
    kinds2: validKinds(raw.kinds2, 2) ? raw.kinds2 : DEFAULT_LAYOUT.kinds2,
    kinds3: validKinds(raw.kinds3, 3) ? raw.kinds3 : DEFAULT_LAYOUT.kinds3,
    ratios2: validRatios(raw.ratios2, 2) ? raw.ratios2 : DEFAULT_LAYOUT.ratios2,
    ratios3: validRatios(raw.ratios3, 3) ? raw.ratios3 : DEFAULT_LAYOUT.ratios3,
    fullscreen:
      typeof raw.fullscreen === 'number' && raw.fullscreen >= 0 && raw.fullscreen < (raw.mode === 3 ? 3 : 2)
        ? raw.fullscreen
        : null,
  };
}

export function saveLayout(l: Layout): boolean {
  return lsSet('layout', l);
}
