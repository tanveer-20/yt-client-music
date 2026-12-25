import type { ReactNode } from 'react';
import { AlertCircle, Check, Loader2, ShieldCheck } from 'lucide-react';

/**
 * Shared pieces of the service pages (Spotify, Discord, Extension, Add-ons).
 * Each page reads: title, the state surface, then the steps or controls, then
 * the privacy note.
 */

export type ServiceTone = 'on' | 'off' | 'busy';

interface ServiceStateProps {
  /** Names the surface for screen readers, for example "Spotify connection". */
  title: string;
  /** The service's own icon. */
  icon: ReactNode;
  tone: ServiceTone;
  /** The state in words: "Connected as …", "Not connected". */
  label: string;
  detail?: ReactNode;
  /** Buttons that change the state. Risky ones last. */
  action?: ReactNode;
  /** More rows on the same surface, such as the form that connects. */
  children?: ReactNode;
}

/** The surface at the top of a service page that says where things stand. */
export function ServiceState({ title, icon, tone, label, detail, action, children }: ServiceStateProps) {
  return (
    <section className="group service-state" aria-label={title}>
      <div className="surface group-list">
        <div className="setting-row wraps service-state-row">
          <span className="service-icon" data-tone={tone} aria-hidden="true">
            {tone === 'busy' ? <Loader2 size={20} className="motion-safe:animate-spin" /> : icon}
            {tone === 'on' && (
              <span className="service-icon-badge">
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </span>
          <div className="setting-text" role="status">
            <span className="setting-label">{label}</span>
            {detail && <span className="setting-help">{detail}</span>}
          </div>
          {action && <div className="service-actions">{action}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}

/** What the service sees and keeps. Always the last thing on the page. */
export function PrivacyNote({ title = 'Privacy', children }: { title?: string; children: ReactNode }) {
  return (
    <section className="group privacy-note">
      <h2 className="group-title">
        <ShieldCheck size={18} aria-hidden="true" /> {title}
      </h2>
      <div className="privacy-body">{children}</div>
    </section>
  );
}

/** An error in words, with the way to try again. */
export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="surface inline-alert service-alert" role="alert">
      <AlertCircle size={18} />
      <span className="service-alert-text">{message}</span>
      {onRetry && (
        <button type="button" className="secondary-btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
