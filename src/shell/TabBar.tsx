import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePresence } from '@/hooks/usePresence';
import { Ellipsis, Home, Library, Search } from 'lucide-react';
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
          className="more-sheet link-sheet"
          data-closing={sheet.closing ? 'true' : undefined}
          inert={sheet.closing}
          role="dialog"
          aria-label="More"
        >
          {MORE_LINKS.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} aria-current={isCurrent(to) ? 'page' : undefined}>
              <Icon size={19} className="nav-icon" />
              {label}
            </Link>
          ))}
        </div>
      )}
      <nav className="tab-bar glass" aria-label="Primary">
        <NavLink to="/" end className="tab-item">
          <Home size={21} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/search" className="tab-item">
          <Search size={21} />
          <span>Search</span>
        </NavLink>
        <Link
          to="/library"
          className="tab-item"
          aria-current={location.pathname === '/library' ? 'page' : undefined}
        >
          <Library size={21} />
          <span>Library</span>
        </Link>
        <button
          type="button"
          className="tab-item"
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
