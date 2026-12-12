import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useUIStore, type Notice } from '@/state/ui';
import { usePresence } from '@/hooks/usePresence';

const VISIBLE_MS = 8000;

/** A short message that rises above the player bar, then leaves on its own. */
export function NoticeToast() {
  const notice = useUIStore((s) => s.notice);
  const dismiss = useUIStore((s) => s.dismissNotice);
  const [shown, setShown] = useState<Notice | null>(notice);
  const presence = usePresence(Boolean(notice), 240);

  useEffect(() => {
    if (notice) setShown(notice);
  }, [notice]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismiss, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);

  if (!presence.mounted || !shown) return null;

  return (
    <div
      className="notice-toast"
      role="status"
      aria-live="polite"
      data-closing={presence.closing ? 'true' : undefined}
    >
      <p>{shown.text}</p>
      {shown.action && (
        <Link to={shown.action.to} className="notice-action" onClick={dismiss}>
          {shown.action.label}
        </Link>
      )}
      <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  );
}
