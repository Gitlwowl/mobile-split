import { useEffect, useRef, useState } from 'react';
import { copyText } from '../clipboard';
import { useDraft, type SaveStatus } from '../draft';
import { lsGet, lsSet } from '../storage';
import { useToast } from '../toast';
import { PaneFrame, Sheet, type PaneCommon } from '../ui';

const STATUS_LABEL: Record<SaveStatus, string> = {
  loading: '読込中',
  pending: '保存中…',
  saved: '保存済み',
  error: '保存失敗',
};

const FONT_SIZES = [16, 18, 20, 22];

export function DraftEditor({ common }: { common: PaneCommon }) {
  const { text, setText, status, ready, flush } = useDraft();
  const toast = useToast();
  const [manual, setManual] = useState(false);
  const [fontSize, setFontSize] = useState(() => {
    const v = lsGet('draftFontSize', 17);
    return v >= 16 && v <= 24 ? v : 17;
  });
  const taRef = useRef<HTMLTextAreaElement>(null);
  const scrollKey = `pane:${common.paneId}:draftScroll`;

  // スクロール位置の復元・保存
  useEffect(() => {
    const ta = taRef.current;
    if (!ta || !ready) return;
    ta.scrollTop = lsGet(scrollKey, 0);
    let t: number | null = null;
    const onScroll = () => {
      if (t) window.clearTimeout(t);
      t = window.setTimeout(() => lsSet(scrollKey, ta.scrollTop), 300);
    };
    ta.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ta.removeEventListener('scroll', onScroll);
      if (t) window.clearTimeout(t);
    };
  }, [ready, scrollKey]);

  const onCopy = async () => {
    if (!text) {
      toast('原稿が空です', 'info');
      return;
    }
    const ok = await copyText(text);
    if (ok) {
      toast('原稿をコピーしました', 'success');
    } else {
      toast('自動コピーできませんでした。表示された原稿を選択してコピーしてください。', 'error');
      setManual(true);
    }
  };

  const chars = Array.from(text.replace(/\r?\n/g, '')).length;

  const controls = (
    <>
      <button type="button" className="btn btn-primary btn-copy" onClick={onCopy}>
        原稿をコピー
      </button>
      <span className={`save-status status-${status}`} role="status" aria-live="polite">
        <span className="chars">{chars.toLocaleString()}字</span>
        <span>{STATUS_LABEL[status]}</span>
      </span>
    </>
  );

  const menu = (close: () => void) => (
    <>
      <div className="menu-row">
        <span className="menu-label">文字サイズ</span>
        <div className="segmented">
          {FONT_SIZES.map((s) => (
            <button
              key={s}
              type="button"
              className={`seg-btn ${fontSize === s ? 'is-active' : ''}`}
              aria-pressed={fontSize === s}
              onClick={() => {
                setFontSize(s);
                lsSet('draftFontSize', s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="btn btn-block btn-secondary"
        onClick={() => {
          close();
          setManual(true);
        }}
      >
        手動コピー用に原稿を表示
      </button>
      <p className="menu-note">
        原稿は入力のたびに端末内へ自動保存されます（{STATUS_LABEL[status]}・{chars.toLocaleString()}字）。
      </p>
    </>
  );

  return (
    <PaneFrame common={common} controls={controls} menu={menu}>
      <textarea
        ref={taRef}
        className="draft-text"
        style={{ fontSize }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={flush}
        placeholder={ready ? 'ここに発表原稿を入力します。自動で保存されます。' : '読み込み中…'}
        readOnly={!ready}
        aria-label="発表原稿"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
      {manual && <ManualCopy text={text} onClose={() => setManual(false)} />}
    </PaneFrame>
  );
}

function ManualCopy({ text, onClose }: { text: string; onClose: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const selectAll = () => {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
  };
  useEffect(() => {
    const t = window.setTimeout(selectAll, 50);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <Sheet title="原稿を手動でコピー" onClose={onClose}>
      <p className="menu-note">
        下の欄で「全文を選択」を押し、選択部分を長押しして「コピー」を選んでください。メモアプリなどに貼り付けできます。
      </p>
      <button type="button" className="btn btn-block btn-primary" onClick={selectAll}>
        全文を選択
      </button>
      <textarea
        ref={ref}
        className="manual-copy"
        value={text}
        inputMode="none"
        onChange={() => undefined}
        aria-label="コピー用の原稿全文"
      />
    </Sheet>
  );
}
