import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

export type ToastType = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

type ShowToast = (message: string, type?: ToastType) => void;

const ToastContext = createContext<ShowToast>(() => undefined);

export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const show = useCallback<ShowToast>((message, type = 'info') => {
    const id = ++seq.current;
    setItems((prev) => [...prev.filter((t) => t.message !== message), { id, type, message }].slice(-3));
    window.setTimeout(
      () => setItems((prev) => prev.filter((t) => t.id !== id)),
      type === 'error' ? 6000 : 2500,
    );
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-area" aria-live="polite" aria-atomic="false">
        {items.map((t) => (
          <div
            key={t.id}
            className={`toast toast-${t.type}`}
            role={t.type === 'error' ? 'alert' : 'status'}
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
