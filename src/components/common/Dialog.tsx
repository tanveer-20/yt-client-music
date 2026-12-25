import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface DialogProps {
  title: string;
  /** Runs once the dialog has closed and focus is back where it was. */
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

/** A small modal. The browser's own dialog keeps focus inside and handles Escape. */
export function Dialog({ title, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => ref.current?.close();

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === ref.current) close();
      }}
      // The player's shortcuts must not hear keys pressed in here.
      onKeyDown={(event) => event.stopPropagation()}
      className="m-auto w-[min(400px,calc(100vw-32px))] rounded-xl border border-[var(--labelDivider)] bg-[var(--opaqueShelfBG)] text-[var(--systemPrimary)] shadow-2xl backdrop:bg-black/50"
    >
      <div className="relative p-5">
        <h2 id={titleId} className="t-title-2 mb-3 pr-10 break-words">
          {title}
        </h2>
        {children(close)}
        <button type="button" className="icon-btn absolute top-3 right-3" aria-label="Close" onClick={close}>
          <X size={17} />
        </button>
      </div>
    </dialog>,
    document.body
  );
}
