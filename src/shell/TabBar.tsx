import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePresence } from '@/hooks/usePresence';
import {
  BarChart3,
  Blocks,
  Ellipsis,
  Home,
  Library,
  Radio,
  Search,
  Settings,
  UserRound,
} from 'lucide-react';

const MORE_LINKS = [
  { to: '/replay', label: 'Replay', icon: BarChart3 },
  { to: '/listen-together', label: 'Listen together', icon: Radio },
  { to: '/integrations', label: 'Connections', icon: Blocks },
  { to: '/account', label: 'Account', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
];

/** Mobile primary navigation, docked at the bottom within thumb reach. */
export function TabBar() {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheet = usePresence(moreOpen, 220);
  const moreActive = [...MORE_LINKS.map((link) => link.to), '/addons', '/extension', '/spotify', '/discord'].some(
    (path) => location.pathname.startsWith(path)
  );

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
          className="more-sheet"
          data-closing={sheet.closing ? 'true' : undefined}
          inert={sheet.closing}
          role="dialog"
          aria-label="More"
        >
          {MORE_LINKS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className="more-link">
              <Icon size={19} className="nav-icon" />
              {label}
            </NavLink>
          ))}
        </div>
      )}
      <nav className="tab-bar" aria-label="Primary">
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
