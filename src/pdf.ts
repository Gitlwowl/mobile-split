// PDF.js の読み込みと文書キャッシュ
// legacy ビルドを使い、Worker・cMap・標準フォントはすべてアプリに同梱（CDN 非依存）
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { getFileData } from './db';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const PDF_WORKER_URL = workerUrl;

const cMapUrl = new URL('pdfjs/cmaps/', document.baseURI).href;
const standardFontDataUrl = new URL('pdfjs/standard_fonts/', document.baseURI).href;

const cache = new Map<string, Promise<PDFDocumentProxy>>();

export function loadPdf(id: string): Promise<PDFDocumentProxy> {
  const hit = cache.get(id);
  if (hit) return hit;
  const p = (async () => {
    const data = await getFileData(id);
    if (!data) throw new Error('PDFデータが見つかりません。もう一度読み込んでください。');
    const task = pdfjs.getDocument({
      data: new Uint8Array(data),
      cMapUrl,
      cMapPacked: true,
      standardFontDataUrl,
      isEvalSupported: false,
    });
    return task.promise;
  })();
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  return p;
}

export function unloadPdf(id: string): void {
  const p = cache.get(id);
  cache.delete(id);
  p?.then((d) => d.destroy()).catch(() => undefined);
}

/** ファイル先頭が %PDF か確認 */
export function looksLikePdf(buf: ArrayBuffer): boolean {
  const head = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength));
  const s = String.fromCharCode(...head);
  return s.includes('%PDF');
}

export type { PDFDocumentProxy };
