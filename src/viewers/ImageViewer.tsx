import { useEffect, useState } from 'react';
import { describeError, formatBytes, getFileData } from '../db';
import { useFiles } from '../files';
import { lsGet, lsSet } from '../storage';
import { EmptyState, FileButton, Icon, PaneFrame, type PaneCommon } from '../ui';
import { clampZoom, useElementWidth, useZoomable } from '../useZoomable';

export function ImageViewer({ common }: { common: PaneCommon }) {
  const { files, importImages, remove, loaded } = useFiles();
  const images = files.filter((f) => f.kind === 'image');

  const [selId, setSelId] = useState<string | null>(() => lsGet(`pane:${common.paneId}:img`, null));
  let index = images.findIndex((f) => f.id === selId);
  if (index < 0) index = images.length ? 0 : -1;
  const current = index >= 0 ? images[index] : null;

  const [zoom, setZoomState] = useState(() => clampZoom(lsGet(`pane:${common.paneId}:imgzoom`, 1)));
  const setZoom = (z: number) => {
    setZoomState(z);
    lsSet(`pane:${common.paneId}:imgzoom`, z);
  };
  const { scrollRef, contentRef, zoomTo } = useZoomable(zoom, setZoom);
  const width = useElementWidth(scrollRef);

  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (current) lsSet(`pane:${common.paneId}:img`, current.id);
  }, [current, common.paneId]);

  // 画像データを読み出して表示用URLを作る
  const currentId = current?.id ?? null;
  const currentType = current?.type ?? 'image/jpeg';
  useEffect(() => {
    setError(null);
    setNatural(null);
    if (!currentId) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let made: string | null = null;
    getFileData(currentId)
      .then((buf) => {
        if (cancelled) return;
        if (!buf) throw new Error('画像データが見つかりません');
        made = URL.createObjectURL(new Blob([buf], { type: currentType }));
        setUrl(made);
      })
      .catch((e) => !cancelled && setError(`画像を開けませんでした：${describeError(e)}`));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [currentId, currentType]);

  const go = (d: number) => {
    if (!images.length) return;
    const next = Math.min(images.length - 1, Math.max(0, index + d));
    if (next === index) return;
    setSelId(images[next].id);
    const sc = scrollRef.current;
    if (sc) {
      sc.scrollTop = 0;
      sc.scrollLeft = 0;
    }
  };

  const onImport = async (list: File[]) => {
    const ids = await importImages(list.slice(0, 50));
    if (ids.length) setSelId(ids[0]);
  };

  const onDelete = async (id: string, name: string) => {
    if (!window.confirm(`「${name}」を端末から削除しますか？`)) return;
    await remove(id);
  };

  const onDeleteAll = async () => {
    if (!window.confirm(`写真${images.length}枚をすべて端末から削除しますか？`)) return;
    for (const f of images) await remove(f.id);
  };

  const avail = Math.max(120, width - 16);
  const cssW = Math.round(avail * zoom);
  const cssH = natural ? Math.round((cssW * natural.h) / natural.w) : undefined;

  const fitWhole = () => {
    const sc = scrollRef.current;
    if (!sc || !natural) return;
    const h1 = (avail * natural.h) / natural.w;
    zoomTo(Math.min(1, (sc.clientHeight - 16) / h1));
  };

  const controls = current ? (
    <>
      <button type="button" className="btn btn-icon" onClick={() => go(-1)} disabled={index <= 0} aria-label="前の写真">
        <Icon name="prev" />
      </button>
      <label className="page-select">
        <span className="visually-hidden">写真番号</span>
        <select value={index} onChange={(e) => setSelId(images[Number(e.target.value)]?.id ?? null)}>
          {images.map((f, i) => (
            <option key={f.id} value={i}>
              {`${i + 1} / ${images.length}`}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn btn-icon"
        onClick={() => go(1)}
        disabled={index >= images.length - 1}
        aria-label="次の写真"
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
      <FileButton accept="image/*" multiple onFiles={(l) => (close(), void onImport(l))} primary>
        写真を追加（複数選択できます）
      </FileButton>
      {current && (
        <div className="menu-row">
          <span className="menu-label">表示倍率 {Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-secondary" onClick={() => (zoomTo(1), close())}>
            幅に合わせる
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => (fitWhole(), close())}>
            全体表示
          </button>
        </div>
      )}
      <h3 className="menu-heading">保存済みの写真（{images.length}枚）</h3>
      {images.length === 0 && <p className="menu-note">まだありません。</p>}
      <ul className="file-list">
        {images.map((f, i) => (
          <li key={f.id} className={f.id === current?.id ? 'is-current' : ''}>
            <button
              type="button"
              className="file-open"
              aria-current={f.id === current?.id}
              onClick={() => {
                setSelId(f.id);
                close();
              }}
            >
              <span className="file-name">
                {i + 1}. {f.name}
              </span>
              <span className="file-size">
                {formatBytes(f.size)}
                {f.id === current?.id ? '・表示中' : ''}
              </span>
            </button>
            <button type="button" className="btn btn-danger-text" onClick={() => onDelete(f.id, f.name)}>
              削除
            </button>
          </li>
        ))}
      </ul>
      {images.length > 1 && (
        <button type="button" className="btn btn-block btn-danger-outline" onClick={() => (close(), void onDeleteAll())}>
          写真をすべて削除
        </button>
      )}
    </>
  );

  return (
    <PaneFrame common={common} controls={controls} menu={menu}>
      <div className="viewer-scroll" ref={scrollRef}>
        {!current ? (
          loaded ? (
            <EmptyState title="写真がまだありません">
              <p>教科書を撮影した写真を、写真ライブラリから複数まとめて追加できます。</p>
              <FileButton accept="image/*" multiple onFiles={onImport} primary>
                写真を追加
              </FileButton>
            </EmptyState>
          ) : null
        ) : error ? (
          <EmptyState title="写真を表示できません">
            <p className="error-text">{error}</p>
          </EmptyState>
        ) : (
          <div className="img-page" ref={contentRef} style={{ width: cssW, height: cssH }}>
            {url && (
              <img
                src={url}
                alt={`写真 ${index + 1}枚目：${current.name}`}
                draggable={false}
                onLoad={(e) =>
                  setNatural({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })
                }
                onError={() => setError('この形式の画像は表示できません（JPEG/PNG推奨）')}
              />
            )}
          </div>
        )}
      </div>
    </PaneFrame>
  );
}
