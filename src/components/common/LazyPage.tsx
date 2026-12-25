import { useEffect, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import { PageError } from './ErrorBoundary';

type LoadPage = () => Promise<{ default: ComponentType }>;

/**
 * Some browsers remember a failed import, and every shared file it pulled in,
 * until the tab is reloaded. Fetching the page's own file first is safe to
 * repeat, so the import only starts once the server is known to have it.
 */
async function importPage(load: LoadPage): Promise<ComponentType> {
  const path = /import\(["'`]([^"'`]+)/.exec(load.toString())?.[1];
  if (path) {
    const file = await fetch(new URL(path, import.meta.url)).catch(() => null);
    if (!file || file.status >= 500) {
      throw new Error('Rem could not be reached. Check your connection, then try again.');
    }
    // A host answers for a file from an older version with a 404 or the home page.
    if (!file.ok || !file.headers.get('content-type')?.includes('javascript')) {
      throw new Error('Rem was updated since you opened it. Reload to get the new version.');
    }
    await file.text(); // finish the download, so the import finds it in the cache
  }
  try {
    return (await load()).default;
  } catch (error) {
    console.error('Page import failed:', error);
    throw new Error('Part of this page did not arrive. Try again, or reload if that does not help.');
  }
}

/**
 * A route's `lazy` for a page. The router keeps a rejected `lazy` for good, so
 * this never rejects: a page that fails to load becomes one that shows the
 * error and can still turn into the real page.
 */
export function lazyPage(load: LoadPage) {
  return async (): Promise<{ Component: ComponentType }> => {
    try {
      return { Component: await importPage(load) };
    } catch (error) {
      return { Component: recoverable(load, error as Error) };
    }
  };
}

function recoverable(load: LoadPage, firstError: Error): ComponentType {
  let Page: ComponentType | null = null;
  let shown = false;

  return function RecoverablePage() {
    const [error, setError] = useState(firstError);
    const [busy, setBusy] = useState(false);
    const { key } = useLocation();

    const retry = async () => {
      setBusy(true);
      try {
        Page = await importPage(load);
      } catch (caught) {
        setError(caught as Error);
      }
      setBusy(false);
    };

    // Coming back to the page is another try.
    useEffect(() => {
      if (shown && !Page) void retry();
      shown = true;
    }, [key]);

    if (Page) return <Page />;
    return <PageError message={error.message} busy={busy} onRetry={() => void retry()} />;
  };
}
