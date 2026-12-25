import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router-dom';
import { ErrorState } from './States';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorState
          message={this.state.error.message}
          onRetry={() => {
            this.setState({ error: null });
            window.location.reload();
          }}
        />
      );
    }
    return this.props.children;
  }
}

interface PageErrorProps {
  message?: string;
  busy?: boolean;
  onRetry: () => void;
}

/** A page that failed. It fills the page area only, so the player stays in reach. */
export function PageError({ message, busy, onRetry }: PageErrorProps) {
  return (
    <div className="page">
      <ErrorState message={message || 'This page failed to load.'}>
        <div className="row gap-2 flex-wrap justify-center mt-2">
          <button
            type="button"
            className="primary-btn"
            aria-disabled={busy}
            onClick={busy ? undefined : onRetry}
          >
            {busy ? 'Trying…' : 'Try again'}
          </button>
          <button type="button" className="secondary-btn" onClick={() => window.location.reload()}>
            Reload Rem
          </button>
        </div>
        <p className="t-footnote">Reloading stops the music.</p>
      </ErrorState>
    </div>
  );
}

export function RouteError() {
  const error = useRouteError() as { statusText?: string; message?: string } | undefined;
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <PageError
      message={error?.statusText || error?.message}
      onRetry={() => navigate(location, { replace: true, state: location.state })}
    />
  );
}
