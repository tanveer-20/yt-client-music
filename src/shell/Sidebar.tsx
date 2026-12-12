import { Link, NavLink, useLocation } from 'react-router-dom';
import { BarChart3, Blocks, Clock3, Heart, Home, Library, Radio, Search, Settings, UserRound } from 'lucide-react';
import { useLibraryStore } from '@/state/library';

export function Sidebar() {
  const location = useLocation();
  // NavLink ignores the query string, so the three Library links would all
  // light up together. Work out the active tab ourselves.
  const libraryTab =
    location.pathname === '/library' ? new URLSearchParams(location.search).get('tab') || 'all' : null;
  const connections = ['/integrations', '/addons', '/extension', '/spotify', '/discord'].some((path) =>
    location.pathname.startsWith(path)
  );
  const libraryCurrent = (tab: string) => (libraryTab === tab ? ('page' as const) : undefined);
  const liked = useLibraryStore((s) => s.liked.length);
  const recent = useLibraryStore((s) => s.recent.length);


  return (
    <aside className="sidebar" aria-label="Primary">
      <NavLink to="/" className="brand" aria-label="Rem home">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">Rem</span>
      </NavLink>

      <nav className="nav-group" aria-label="Browse">
        <NavLink to="/" end className="nav-item">
          <Home size={17} className="nav-icon" />
          Home
        </NavLink>
        <NavLink to="/search" className="nav-item">
          <Search size={17} className="nav-icon" />
          Search
        </NavLink>
      </nav>

      <nav className="nav-group" aria-label="Library">
        <div className="nav-label">Library</div>
        <Link to="/library?tab=liked" className="nav-item" aria-current={libraryCurrent('liked')}>
          <Heart size={17} className="nav-icon" />
          Favourites
          {liked > 0 && <span className="nav-count">{liked}</span>}
        </Link>
        <Link to="/library?tab=recent" className="nav-item" aria-current={libraryCurrent('recent')}>
          <Clock3 size={17} className="nav-icon" />
          Recently played
          {recent > 0 && <span className="nav-count">{recent}</span>}
        </Link>
        <Link to="/library" className="nav-item" aria-current={libraryCurrent('all')}>
          <Library size={17} className="nav-icon" />
          All library
        </Link>
      </nav>

      <nav className="nav-group" aria-label="Listen">
        <div className="nav-label">Listen</div>
        <NavLink to="/replay" className="nav-item">
          <BarChart3 size={17} className="nav-icon" />
          Replay
        </NavLink>
        <NavLink to="/listen-together" className="nav-item">
          <Radio size={17} className="nav-icon" />
          Listen together
        </NavLink>
      </nav>

      <nav className="mt-auto nav-group nav-foot" aria-label="You">
        <Link to="/integrations" className="nav-item" aria-current={connections ? 'page' : undefined}>
          <Blocks size={17} className="nav-icon" />
          Connections
        </Link>
        <NavLink to="/account" className="nav-item">
          <UserRound size={17} className="nav-icon" />
          Account
        </NavLink>
        <NavLink to="/settings" className="nav-item">
          <Settings size={17} className="nav-icon" />
          Settings
        </NavLink>
      </nav>
    </aside>
  );
}
