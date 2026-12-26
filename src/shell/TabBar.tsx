import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePresence } from '@/hooks/usePresence';
import { Ellipsis, Home, Library, Search } from 'lucide-react';
import { Lens } from './Lens';
import { LISTEN_LINKS, YOU_LINKS, isConnectionPath } from './navLinks';

const MORE_LINKS = [...LISTEN_LINKS, ...YOU_LINKS];

/** Mobile primary navigation, docked at the bottom within thumb reach. */
export function TabBar() {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheet = usePresence(moreOpen, 220);
  const connections = isConnectionPath(location.pathname);
  const isCurrent = (to: string) =>
    to === '/integrations' ? connections : location.pathname.startsWith(to);
  const moreActive = MORE_LINKS.some((link) => isCurrent(link.to));
  // The one tab the highlight sits under. An open More menu takes it, so two
  // tabs never look selected at once.
  const shown = moreOpen
    ? 3
    : location.pathname === '/'
      ? 0
      : location.pathname.startsWith('/search')
        ? 1
        : location.pathname.startsWith('/library')
          ? 2
          : moreActive
            ? 3
            : -1;

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!moreOpen) return;
    sheetRef.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <>
      {sheet.mounted && (
        <div
          className="more-scrim"
          data-closing={sheet.closing ? 'true' : undefined}
          onClick={() => setMoreOpen(false)}
          aria-hidden="true"
        />
      )}
      {sheet.mounted && (
        <div
          ref={sheetRef}
          className="more-sheet link-sheet glass"
          data-closing={sheet.closing ? 'true' : undefined}
          inert={sheet.closing}
          role="dialog"
          aria-label="More"
        >
          <Lens />
          {MORE_LINKS.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} aria-current={isCurrent(to) ? 'page' : undefined}>
              <Icon size={19} className="nav-icon" />
              {label}
            </Link>
          ))}
        </div>
      )}
      <nav className="tab-bar glass" aria-label="Primary">
        <Lens />
        <span
          className="tab-indicator"
          aria-hidden="true"
          data-hidden={shown < 0 ? 'true' : undefined}
          style={{ ['--tab' as string]: Math.max(shown, 0) }}
        />
        <NavLink to="/" end className="tab-item" data-shown={shown === 0 || undefined}>
          <Home size={21} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/search" className="tab-item" data-shown={shown === 1 || undefined}>
          <Search size={21} />
          <span>Search</span>
        </NavLink>
        <Link
          to="/library"
          className="tab-item"
          data-shown={shown === 2 || undefined}
          aria-current={location.pathname === '/library' ? 'page' : undefined}
        >
          <Library size={21} />
          <span>Library</span>
        </Link>
        <button
          type="button"
          className="tab-item"
          data-shown={shown === 3 || undefined}
          aria-expanded={moreOpen}
          aria-current={moreActive && !moreOpen ? 'page' : undefined}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <Ellipsis size={21} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
