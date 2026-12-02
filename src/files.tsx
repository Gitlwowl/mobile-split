import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { deleteFile, describeError, listFiles, newId, putFile, requestPersist, type FileMeta } from './db';
import { looksLikePdf, unloadPdf } from './pdf';
import { useToast } from './toast';

interface FilesApi {
  files: FileMeta[];
  loaded: boolean;
  loadError: string | null;
  importPdfs: (files: File[]) => Promise<string[]>;
  importImages: (files: File[]) => Promise<string[]>;
  remove: (id: string) => Promise<void>;
}

const FilesContext = createContext<FilesApi | null>(null);

export function useFiles(): FilesApi {
  const v = useContext(FilesContext);
  if (!v) throw new Error('FilesProvider がありません');
  return v;
}

function isImage(f: File): boolean {
  return f.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(f.name);
}

export function FilesProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setFiles(await listFiles());
      setLoadError(null);
    } catch (e) {
      const msg = `保存済み資料を読み込めませんでした：${describeError(e)}`;
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoaded(true);
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = useCallback(
    async (list: File[], kind: 'pdf' | 'image') => {
      const ids: string[] = [];
      let failed = 0;
      const base = Date.now();
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        try {
          if (kind === 'image' && !isImage(f)) throw new Error(`${f.name} は画像ではありません`);
          const buf = await f.arrayBuffer();
          if (kind === 'pdf' && !looksLikePdf(buf)) throw new Error(`${f.name} はPDFとして読み込めません`);
          const meta: FileMeta = {
            id: newId(),
            kind,
            name: f.name || (kind === 'pdf' ? '資料.pdf' : `写真${i + 1}`),
            type: f.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg'),
            size: buf.byteLength,
            addedAt: base + i,
          };
          await putFile(meta, buf);
          ids.push(meta.id);
        } catch (e) {
          failed++;
          toast(`保存に失敗しました：${describeError(e)}`, 'error');
        }
      }
      await refresh();
      if (ids.length) {
        void requestPersist();
        const what = kind === 'pdf' ? 'PDF' : '写真';
        toast(`${what}を${ids.length}件保存しました${failed ? `（${failed}件失敗）` : ''}`, 'success');
      }
      return ids;
    },
    [refresh, toast],
  );

  const importPdfs = useCallback((l: File[]) => save(l, 'pdf'), [save]);
  const importImages = useCallback((l: File[]) => save(l, 'image'), [save]);

  const remove = useCallback(
    async (id: string) => {
      try {
        unloadPdf(id);
        await deleteFile(id);
        toast('削除しました', 'success');
      } catch (e) {
        toast(`削除に失敗しました：${describeError(e)}`, 'error');
      }
      await refresh();
    },
    [refresh, toast],
  );

  return (
    <FilesContext.Provider value={{ files, loaded, loadError, importPdfs, importImages, remove }}>
      {children}
    </FilesContext.Provider>
  );
}
