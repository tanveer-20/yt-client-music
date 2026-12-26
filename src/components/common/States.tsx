import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Loader2, Moon, SearchX } from 'lucide-react';
import { isServerAsleep, wakeServer } from '@/data/music/api';

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="empty-state" role="status" aria-live="polite">
      <Loader2 size={26} className="animate-spin" />
      <span className="t-callout">{label}</span>
    </div>
  );
}

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
  children?: ReactNode;
  /** The failure itself; a sleeping server gets a button that wakes it. */
  error?: unknown;
}

type WakeStatus = 'idle' | 'waking' | 'failed';

/**
 * Rem's hosted server is asleep. One press wakes it and waits, showing how
 * long it has taken, then loads the page again. No sign-in is needed: any
 * request starts a sleeping Render instance.
 */
function ServerAsleepState({ onAwake }: { onAwake?: () => void }) {
  const [status, setStatus] = useState<WakeStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const wake = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus('waking');
    setSeconds(0);
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    const awake = await wakeServer(controller.signal);
    window.clearInterval(timer);
    if (controller.signal.aborted) return;
    if (awake) {
      setStatus('idle');
      onAwake?.();
    } else {
      setStatus('failed');
    }
  };

  return (
    <div className="empty-state" role="alert" aria-live="polite">
      {status === 'waking' ? <Loader2 size={30} className="animate-spin" /> : <Moon size={30} />}
      <h3>{status === 'waking' ? 'Waking up the server' : "Rem's server is asleep"}</h3>
      <p className="t-body-reduced">
        {status === 'waking'
          ? `This usually takes about half a minute. ${seconds}s so far.`
          : status === 'failed'
            ? "It didn't wake up this time. Try again in a minute."
            : 'It sleeps when nobody has used it for a while. Waking it takes about half a minute.'}
      </p>
      <button type="button" className="primary-btn" onClick={() => void wake()} disabled={status === 'waking'}>
        {status === 'waking' ? 'Waking…' : 'Wake the server'}
      </button>
    </div>
  );
}

export function ErrorState({ message, onRetry, children, error }: ErrorStateProps) {
  if (isServerAsleep(error)) return <ServerAsleepState onAwake={onRetry} />;
  return (
    <div className="empty-state" role="alert">
      <AlertCircle size={30} />
      <h3>That didn’t load</h3>
      <p className="t-body-reduced">{message || 'The request could not be completed.'}</p>
      {children}
      {onRetry && (
        <button type="button" className="secondary-btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon ?? <SearchX size={30} />}
      <h3>{title}</h3>
      {description && <p className="t-body-reduced">{description}</p>}
      {action}
    </div>
  );
}
