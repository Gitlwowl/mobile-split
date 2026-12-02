import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KIND_LABEL, type ContentKind } from './layout';

type IconName = 'prev' | 'next' | 'plus' | 'minus' | 'caret' | 'close';

const PATHS: Record<IconName, string> = {
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  caret: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="閉じる">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export interface PaneCommon {
  paneId: string;
  kind: ContentKind;
  setKind: (k: ContentKind) => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  /** 分割領域の番号（1始まり、読み上げ用） */
  index: number;
}

/** 各分割領域の枠：上部ツールバー（表示切替メニュー・操作・全画面）＋本体 */
export function PaneFrame({
  common,
  controls,
  menu,
  children,
}: {
  common: PaneCommon;
  controls?: ReactNode;
  menu?: (close: () => void) => ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const label = KIND_LABEL[common.kind];
  return (
    <section className="pane" aria-label={`領域${common.index}：${label}`}>
      <div className="pane-toolbar">
        <button
          type="button"
          className="btn btn-menu"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          title="表示内容の切替・読み込み"
        >
          <span>{label}</span>
          <Icon name="caret" size={16} />
        </button>
        <div className="pane-controls">{controls}</div>
        <button
          type="button"
          className="btn btn-text btn-full"
          onClick={common.toggleFullscreen}
          aria-pressed={common.isFullscreen}
        >
          {common.isFullscreen ? '戻す' : '全画面'}
        </button>
      </div>
      <div className="pane-body">{children}</div>
      {open && (
        <Sheet title={`領域${common.index}の表示`} onClose={close}>
          <fieldset className="kind-switch">
            <legend>表示内容</legend>
            <div className="segmented">
              {(['pdf', 'image', 'draft'] as ContentKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`seg-btn ${common.kind === k ? 'is-active' : ''}`}
                  aria-pressed={common.kind === k}
                  onClick={() => {
                    common.setKind(k);
                    close();
                  }}
                >
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </fieldset>
          {menu?.(close)}
        </Sheet>
      )}
    </section>
  );
}

/** ファイル選択ボタン（label でラップした input。iOS で確実に開く） */
export function FileButton({
  accept,
  multiple,
  onFiles,
  children,
  primary,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  children: ReactNode;
  primary?: boolean;
}) {
  return (
    <label className={`btn btn-block ${primary ? 'btn-primary' : 'btn-secondary'}`}>
      {children}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        className="visually-hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (list.length) onFiles(list);
        }}
      />
    </label>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}
