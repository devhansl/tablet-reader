import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './Button';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}

export function Modal({ title, onClose, children, footer, width = 'max-w-2xl' }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previouslyFocused?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-8 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-full w-full ${width} flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-soft outline-none`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border py-3 pr-3 pl-7">
          <h2 id={titleId} className="font-serif text-xl font-semibold">
            {title}
          </h2>
          <IconButton icon={X} label="Schließen" onClick={onClose} />
        </div>
        <div className="overflow-y-auto px-7 py-6">{children}</div>
        {footer && <div className="flex items-center justify-end gap-3 border-t border-border px-7 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
