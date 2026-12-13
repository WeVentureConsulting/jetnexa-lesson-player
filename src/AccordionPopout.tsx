import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface AccordionPopoutProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
}

/**
 * Locked Gold Standard Modal Pop-Out Viewer:
 * - Native <dialog> modal with Escape/backdrop close and focus restoration
 * - Pauses background slide narration on open (one audio track at a time)
 * - Resumes background slide narration on close only if it was playing prior to opening
 */
export default function AccordionPopout({ title, children, onClose }: AccordionPopoutProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const pausedByModal: Array<{ media: HTMLMediaElement; time: number }> = [];
    document.querySelectorAll<HTMLMediaElement>('audio, video').forEach((media) => {
      if (!dialog.contains(media) && !media.paused && !media.ended) {
        pausedByModal.push({ media, time: media.currentTime });
        media.pause();
      }
    });
    return () => {
      dialog.querySelectorAll<HTMLMediaElement>('audio, video').forEach((media) => media.pause());
      if (dialog.open) dialog.close();
      pausedByModal.forEach(({ media, time }) => {
        media.currentTime = time;
        media.play().catch(() => {});
      });
      queueMicrotask(() => returnFocus.current?.focus({ preventScroll: true }));
    };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      className="tbm-procedure-popout"
      aria-labelledby="tbm-procedure-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="tbm-procedure-popout-frame">
        <header>
          <h2 id="tbm-procedure-title" dangerouslySetInnerHTML={{ __html: title }} />
          <button type="button" aria-label="Close" onClick={onClose} autoFocus>
            <X size={22} />
          </button>
        </header>
        <div className="tbm-procedure-popout-body" role="region" aria-label="Details" tabIndex={0}>
          {children}
        </div>
      </section>
    </dialog>,
    document.body
  );
}
