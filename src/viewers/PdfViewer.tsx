import { useEffect, useRef, useState } from 'react';
import { describeError, formatBytes } from '../db';
import { useFiles } from '../files';
import { loadPdf, type PDFDocumentProxy } from '../pdf';
import { lsGet, lsSet } from '../storage';
import { EmptyState, FileButton, Icon, PaneFrame, type PaneCommon } from '../ui';
import { clampZoom, useElementWidth, useZoomable } from '../useZoomable';

interface PdfPos {
  page: number;
  zoom: number;
}

/** iOS の canvas 上限（約1677万px）に余裕を持たせた上限 */
const MAX_CANVAS_PIXELS = 10_000_000;

function releaseCanvas(c: ChildNode | null | undefined) {
  if (c instanceof HTMLCanvasElement) {
    // iOS Safari の canvas メモリを確実に解放する
    c.width = 0;
    c.height = 0;
  }
}

export function PdfViewer({ common }: { common: PaneCommon }) {
  const { files, importPdfs, remove, loaded } = useFiles();
  const pdfs = files.filter((f) => f.kind === 'pdf');

  const [selId, setSelId] = useState<string | null>(() => lsGet(`pane:${common.paneId}:pdf`, null));
  const docId = pdfs.some((p) => p.id === selId) ? selId : (pdfs[pdfs.length - 1]?.id ?? null);
  const docMeta = pdfs.find((p) => p.id === docId);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const restoredFor = useRef<string | null>(null);

  const { scrollRef, contentRef, zoomTo } = useZoomable(zoom, setZoom);
  const width = useElementWidth(scrollRef);

  // 文書の読み込みと前回位置の復元
  useEffect(() => {
    setDoc(null);
    setError(null);
    setPageSize(null);
    restoredFor.current = null;
    if (!docId) return;
    lsSet(`pane:${common.paneId}:pdf`, docId);
    const pos = lsGet<PdfPos>(`pdfpos:${docId}`, { page: 1, zoom: 1 });
    setPage(Math.max(1, Math.floor(pos.page) || 1));
    setZoom(clampZoom(pos.zoom || 1));
    let cancelled = false;
    loadPdf(docId)
      .then((d) => {
        if (cancelled) return;
        setDoc(d);
        setPage((p) => Math.min(Math.max(1, p), d.numPages));
        restoredFor.current = docId;
      })
      .catch((e) => {
        if (!cancelled) setError(`PDFを開けませんでした：${describeError(e)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [docId, common.paneId]);

  // 位置の保存（復元完了後のみ）
  useEffect(() => {
    if (docId && doc && restoredFor.current === docId) lsSet(`pdfpos:${docId}`, { page, zoom });
  }, [docId, doc, page, zoom]);

  // ページの元サイズ
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    doc
      .getPage(page)
      .then((p) => {
        if (cancelled) return;
        const v = p.getViewport({ scale: 1 });
        setPageSize({ w: v.width, h: v.height });
      })
      .catch((e) => !cancelled && setRenderError(describeError(e)));
    return () => {
      cancelled = true;
    };
  }, [doc, page]);

  const avail = Math.max(120, width - 16);
  const cssW = pageSize ? Math.round(avail * zoom) : 0;
  const cssH = pageSize ? Math.round((cssW * pageSize.h) / pageSize.w) : 0;

  // 描画（新しい canvas に描いてから差し替え、ちらつきを防ぐ）
  useEffect(() => {
    if (!doc || !pageSize || !cssW || !cssH) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    let canvas: HTMLCanvasElement | null = null;
    const timer = window.setTimeout(async () => {
      try {
        const p = await doc.getPage(page);
        if (cancelled) return;
        const base = p.getViewport({ scale: 1 });
        const scale = cssW / base.width;
        let ratio = Math.min(window.devicePixelRatio || 1, 3);
        if (cssW * cssH * ratio * ratio > MAX_CANVAS_PIXELS) ratio = Math.sqrt(MAX_CANVAS_PIXELS / (cssW * cssH));
        const vp = p.getViewport({ scale: scale * ratio });
        canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        canvas.className = 'pdf-canvas';
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('描画領域を確保できませんでした');
        task = p.render({ canvasContext: ctx, viewport: vp });
        await task.promise;
        if (cancelled) return;
        const holder = holderRef.current;
        if (!holder) return;
        const old = holder.firstChild;
        holder.replaceChildren(canvas);
        releaseCanvas(old);
        canvas = null;
        setRenderError(null);
      } catch (e) {
        if (cancelled || (e as { name?: string })?.name === 'RenderingCancelledException') return;
        setRenderError(`ページを表示できませんでした：${describeError(e)}`);
      }
    }, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      task?.cancel();
      releaseCanvas(canvas);
    };
  }, [doc, page, pageSize, cssW, cssH]);

  // アンマウント時に canvas を解放
  useEffect(() => {
    const holder = holderRef.current;
    return () => releaseCanvas(holder?.firstChild);
  }, []);

  const numPages = doc?.numPages ?? 0;
  const goTo = (n: number) => {
    if (!numPages) return;
    const next = Math.min(numPages, Math.max(1, n));
    if (next === page) return;
    setPage(next);
    const sc = scrollRef.current;
    if (sc) sc.scrollTop = 0;
  };

  const fitPage = () => {
    const sc = scrollRef.current;
    if (!sc || !pageSize) return;
    const h1 = (avail * pageSize.h) / pageSize.w;
    const z = Math.min(1, (sc.clientHeight - 16) / h1);
    zoomTo(z);
  };

  const onImport = async (list: File[]) => {
    const ids = await importPdfs(list.slice(0, 5));
    if (ids.length) setSelId(ids[ids.length - 1]);
  };

  const onDelete = async (id: string, name: string) => {
    if (!window.confirm(`「${name}」を端末から削除しますか？`)) return;
    await remove(id);
  };

  const controls = docId ? (
    <>
      <button type="button" className="btn btn-icon" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label="前のページ">
        <Icon name="prev" />
      </button>
      <label className="page-select">
        <span className="visually-hidden">ページ番号</span>
        <select value={page} onChange={(e) => goTo(Number(e.target.value))} disabled={!numPages}>
          {Array.from({ length: numPages || 1 }, (_, i) => (
            <option key={i} value={i + 1}>
              {numPages ? `${i + 1} / ${numPages}` : '- / -'}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn btn-icon"
        onClick={() => goTo(page + 1)}
        disabled={!numPages || page >= numPages}
        aria-label="次のページ"
      >
        <Icon name="next" />
      </button>
      <button type="button" className="btn btn-icon" onClick={() => zoomTo(zoom / 1.25)} aria-label="縮小">
        <Icon name="minus" />
      </button>
      <button type="button" className="btn btn-icon" onClick={() => zoomTo(zoom * 1.25)} aria-label="拡大">
        <Icon name="plus" />
      </button>
    </>
  ) : null;

  const menu = (close: () => void) => (
    <>
      <FileButton accept="application/pdf,.pdf" onFiles={(l) => (close(), void onImport(l))} primary>
        PDFを読み込む（「ファイル」から）
      </FileButton>
      {docId && (
        <div className="menu-row">
          <span className="menu-label">表示倍率 {Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-secondary" onClick={() => (zoomTo(1), close())}>
            幅に合わせる
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => (fitPage(), close())}>
            全体表示
          </button>
        </div>
      )}
      <h3 className="menu-heading">保存済みのPDF（{pdfs.length}件）</h3>
      {pdfs.length === 0 && <p className="menu-note">まだありません。</p>}
      <ul className="file-list">
        {pdfs
          .slice()
          .reverse()
          .map((f) => (
            <li key={f.id} className={f.id === docId ? 'is-current' : ''}>
              <button
                type="button"
                className="file-open"
                aria-current={f.id === docId}
                onClick={() => {
                  setSelId(f.id);
                  close();
                }}
              >
                <span className="file-name">{f.name}</span>
                <span className="file-size">
                  {formatBytes(f.size)}
                  {f.id === docId ? '・表示中' : ''}
                </span>
              </button>
              <button type="button" className="btn btn-danger-text" onClick={() => onDelete(f.id, f.name)}>
                削除
              </button>
            </li>
          ))}
      </ul>
    </>
  );

  return (
    <PaneFrame common={common} controls={controls} menu={menu}>
      <div className="viewer-scroll" ref={scrollRef}>
        {!docId ? (
          loaded ? (
            <EmptyState title="PDFがまだありません">
              <p>PowerPointをPDFにしたものを、iPhoneの「ファイル」から読み込めます。</p>
              <FileButton accept="application/pdf,.pdf" onFiles={onImport} primary>
                PDFを読み込む
              </FileButton>
            </EmptyState>
          ) : null
        ) : error ? (
          <EmptyState title="PDFを表示できません">
            <p className="error-text">{error}</p>
            <p>{docMeta?.name}</p>
          </EmptyState>
        ) : (
          <>
            {!doc && <p className="loading">読み込み中…</p>}
            {renderError && <p className="error-text inline-error">{renderError}</p>}
            <div
              className="pdf-page"
              ref={contentRef}
              style={{ width: cssW || undefined, height: cssH || undefined }}
            >
              <div className="pdf-holder" ref={holderRef} />
            </div>
          </>
        )}
      </div>
    </PaneFrame>
  );
}
