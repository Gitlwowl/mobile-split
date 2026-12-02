import { Component, Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatBytes, isPersisted, requestPersist, storageEstimate } from './db';
import { useDraft } from './draft';
import { useFiles } from './files';
import { loadLayout, saveLayout, type ContentKind, type Layout, type SplitMode } from './layout';
import { applyUpdate, retryOffline, usePwaStatus } from './pwa';
import { useToast } from './toast';
import { Sheet, type PaneCommon } from './ui';
import { DraftEditor } from './viewers/DraftEditor';
import { ImageViewer } from './viewers/ImageViewer';
import { PdfViewer } from './viewers/PdfViewer';

const MIN_PANE_PX = 88;

/** キーボード表示時も見えている範囲にアプリを収める（iOS の visualViewport 対応） */
function useViewportFit() {
  const [landscape, setLandscape] = useState(() => window.innerWidth > window.innerHeight);
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const zoomed = vv ? vv.scale > 1.05 : false;
        const h = vv && !zoomed ? vv.height : window.innerHeight;
        const top = vv && !zoomed ? vv.offsetTop : 0;
        root.style.setProperty('--app-h', `${Math.round(h)}px`);
        root.style.setProperty('--app-top', `${Math.round(top)}px`);
        const kb = !!vv && !zoomed && window.innerHeight - vv.height > 120;
        root.classList.toggle('kb-open', kb);
        setLandscape(window.innerWidth > window.innerHeight && window.innerWidth >= 560);
        // iOS がキーボード表示時にページ自体をスクロールさせた分を戻す
        if (!zoomed && (window.scrollY !== 0 || window.scrollX !== 0) && !kb) window.scrollTo(0, 0);
      });
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return landscape;
}

class ErrorBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(error);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="crash" role="alert">
          <p className="crash-title">{this.props.label}でエラーが発生しました</p>
          <p className="error-text">{this.state.error.message}</p>
          <button type="button" className="btn btn-secondary" onClick={() => this.setState({ error: null })}>
            もう一度表示する
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Pane({ common }: { common: PaneCommon }) {
  switch (common.kind) {
    case 'pdf':
      return <PdfViewer common={common} />;
    case 'image':
      return <ImageViewer common={common} />;
    default:
      return <DraftEditor common={common} />;
  }
}

function Divider({
  index,
  horizontal,
  ratios,
  containerRef,
  onChange,
}: {
  index: number;
  horizontal: boolean;
  ratios: number[];
  containerRef: React.RefObject<HTMLDivElement | null>;
  onChange: (r: number[]) => void;
}) {
  const drag = useRef<{ start: number; ratios: number[]; size: number; id: number } | null>(null);

  const apply = (start: number[], delta: number, size: number) => {
    const min = Math.min(0.45, MIN_PANE_PX / Math.max(1, size));
    const pair = start[index] + start[index + 1];
    let a = start[index] + delta;
    a = Math.max(min, Math.min(pair - min, a));
    const next = start.slice();
    next[index] = a;
    next[index + 1] = pair - a;
    onChange(next);
  };

  const available = () => {
    const el = containerRef.current;
    if (!el) return 1;
    const dividers = el.querySelectorAll<HTMLElement>(':scope > .divider');
    let d = 0;
    dividers.forEach((x) => (d += horizontal ? x.offsetWidth : x.offsetHeight));
    return Math.max(1, (horizontal ? el.clientWidth : el.clientHeight) - d);
  };

  return (
    <div
      className="divider"
      role="separator"
      aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-label={`領域${index + 1}と領域${index + 2}の境界（ドラッグで大きさを変更）`}
      aria-valuenow={Math.round(ratios[index] * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add('is-dragging');
        drag.current = {
          start: horizontal ? e.clientX : e.clientY,
          ratios: ratios.slice(),
          size: available(),
          id: e.pointerId,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const pos = horizontal ? e.clientX : e.clientY;
        apply(d.ratios, (pos - d.start) / d.size, d.size);
      }}
      onPointerUp={(e) => {
        drag.current = null;
        e.currentTarget.classList.remove('is-dragging');
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        e.currentTarget.classList.remove('is-dragging');
      }}
      onDoubleClick={() => {
        const pair = ratios[index] + ratios[index + 1];
        const next = ratios.slice();
        next[index] = pair / 2;
        next[index + 1] = pair / 2;
        onChange(next);
      }}
      onKeyDown={(e) => {
        const step = 0.05;
        if (['ArrowUp', 'ArrowLeft'].includes(e.key)) apply(ratios, -step, available());
        else if (['ArrowDown', 'ArrowRight'].includes(e.key)) apply(ratios, step, available());
        else return;
        e.preventDefault();
      }}
    >
      <span className="divider-grip" aria-hidden="true" />
    </div>
  );
}

function StatusSheet({ onClose }: { onClose: () => void }) {
  const pwa = usePwaStatus();
  const { files } = useFiles();
  const { text } = useDraft();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setPersisted(await isPersisted());
    setUsage(await storageEstimate());
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pdfCount = files.filter((f) => f.kind === 'pdf').length;
  const imgCount = files.filter((f) => f.kind === 'image').length;
  const stateLabel = {
    ready: 'オフライン利用可',
    checking: '準備中',
    error: '準備失敗',
    unsupported: '利用不可',
  }[pwa.state];

  return (
    <Sheet title="オフライン準備状況" onClose={onClose}>
      <dl className="status-list">
        <div>
          <dt>アプリ本体</dt>
          <dd>
            <strong className={`state-text state-${pwa.state}`}>{stateLabel}</strong>
            <br />
            {pwa.detail}
          </dd>
        </div>
        <div>
          <dt>通信</dt>
          <dd>{pwa.online ? 'オンライン' : 'オフライン（圏外・機内モード）'}</dd>
        </div>
        <div>
          <dt>端末内の資料</dt>
          <dd>
            PDF {pdfCount}件・写真 {imgCount}枚・原稿 {Array.from(text.replace(/\r?\n/g, '')).length.toLocaleString()}字
          </dd>
        </div>
        <div>
          <dt>保存領域</dt>
          <dd>
            {persisted === true
              ? '永続保存（自動削除されにくい）'
              : persisted === false
                ? '通常（ホーム画面から使うと消えにくくなります）'
                : '確認できません'}
            {usage && usage.quota > 0 && (
              <>
                <br />
                使用量 {formatBytes(usage.usage)} / 上限 約{formatBytes(usage.quota)}
              </>
            )}
          </dd>
        </div>
      </dl>
      <div className="menu-row">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await requestPersist();
            await retryOffline();
            await refresh();
            setBusy(false);
          }}
        >
          {busy ? '確認中…' : '状態を再確認'}
        </button>
        {pwa.needRefresh && (
          <button type="button" className="btn btn-primary" onClick={() => void applyUpdate()}>
            新しい版に更新
          </button>
        )}
      </div>
      <h3 className="menu-heading">電車で使う前の準備</h3>
      <ol className="howto">
        <li>Safariで開き「共有」→「ホーム画面に追加」</li>
        <li>オンラインのままホーム画面のアイコンから起動し、ここが「オフライン利用可」になるのを確認</li>
        <li>ホーム画面のアプリ側でPDF・写真を読み込む（Safariとホーム画面アプリでは保存場所が別です）</li>
        <li>機内モードにしてアプリを完全に終了→再起動し、資料と原稿が表示されるか確認</li>
      </ol>
      <p className="menu-note">MobileSplit v{__APP_VERSION__}・資料や原稿は外部に送信されません。</p>
    </Sheet>
  );
}

export function App() {
  const [layout, setLayout] = useState<Layout>(loadLayout);
  const [statusOpen, setStatusOpen] = useState(false);
  const landscape = useViewportFit();
  const containerRef = useRef<HTMLDivElement>(null);
  const pwa = usePwaStatus();
  const toast = useToast();
  const saveFailed = useRef(false);

  // レイアウトの自動保存
  useEffect(() => {
    const t = window.setTimeout(() => {
      const ok = saveLayout(layout);
      if (!ok && !saveFailed.current) toast('画面配置を保存できませんでした', 'error');
      saveFailed.current = !ok;
    }, 200);
    return () => window.clearTimeout(t);
  }, [layout, toast]);

  useEffect(() => {
    void requestPersist();
  }, []);

  const mode = layout.mode;
  const kinds = mode === 2 ? layout.kinds2 : layout.kinds3;
  const ratios = mode === 2 ? layout.ratios2 : layout.ratios3;
  const fs = layout.fullscreen;

  const setMode = (m: SplitMode) => setLayout((l) => ({ ...l, mode: m, fullscreen: null }));
  const setKind = (i: number, k: ContentKind) =>
    setLayout((l) => {
      const key = l.mode === 2 ? 'kinds2' : 'kinds3';
      const next = l[key].slice();
      next[i] = k;
      return { ...l, [key]: next };
    });
  const setRatios = (r: number[]) => setLayout((l) => ({ ...l, [l.mode === 2 ? 'ratios2' : 'ratios3']: r }));
  const toggleFullscreen = (i: number) => setLayout((l) => ({ ...l, fullscreen: l.fullscreen === i ? null : i }));

  const chip =
    pwa.state === 'ready'
      ? 'オフライン可'
      : pwa.state === 'checking'
        ? '準備中…'
        : pwa.state === 'error'
          ? '準備失敗'
          : 'オフライン不可';

  return (
    <div className="app">
      <header className="app-header">
        <div className="segmented" role="group" aria-label="分割数">
          {([2, 3] as SplitMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`seg-btn ${mode === m && fs === null ? 'is-active' : ''}`}
              aria-pressed={mode === m && fs === null}
              onClick={() => setMode(m)}
            >
              {m}分割
            </button>
          ))}
        </div>
        <div className="header-right">
          {pwa.needRefresh && (
            <button type="button" className="btn btn-primary btn-small" onClick={() => void applyUpdate()}>
              更新
            </button>
          )}
          <button
            type="button"
            className={`status-chip chip-${pwa.state}`}
            onClick={() => setStatusOpen(true)}
            aria-haspopup="dialog"
            aria-label={`オフライン準備状況：${chip}${pwa.online ? '' : '、現在オフライン'}`}
          >
            <span className="dot" aria-hidden="true" />
            {chip}
            {!pwa.online && <span className="offline-tag">圏外</span>}
          </button>
        </div>
      </header>

      <main className={`split ${landscape ? 'split-row' : 'split-col'}`} ref={containerRef}>
        {kinds.map((k, i) => {
          const paneId = `${mode}-${i}`;
          const hidden = fs !== null && fs !== i;
          return (
            <Fragment key={paneId}>
              {i > 0 && fs === null && (
                <Divider
                  index={i - 1}
                  horizontal={landscape}
                  ratios={ratios}
                  containerRef={containerRef}
                  onChange={setRatios}
                />
              )}
              <div className="split-cell" style={{ flexGrow: fs === null ? ratios[i] : 1 }} hidden={hidden}>
                <ErrorBoundary label={`領域${i + 1}`} key={`${paneId}-${k}`}>
                  <Pane
                    common={{
                      paneId,
                      kind: k,
                      index: i + 1,
                      setKind: (nk) => setKind(i, nk),
                      isFullscreen: fs === i,
                      toggleFullscreen: () => toggleFullscreen(i),
                    }}
                  />
                </ErrorBoundary>
              </div>
            </Fragment>
          );
        })}
      </main>

      {statusOpen && <StatusSheet onClose={() => setStatusOpen(false)} />}
    </div>
  );
}

export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary label="アプリ">{children}</ErrorBoundary>;
}
