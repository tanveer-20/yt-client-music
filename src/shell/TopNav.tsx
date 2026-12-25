import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { usePresence } from '@/hooks/usePresence';
import { LISTEN_LINKS, YOU_LINKS, isConnectionPath } from './navLinks';

/** Primary navigation on tablets and desktops: one capsule above the page. */
export function TopNav() {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const presence = usePresence(open, 140);
  const connections = isConnectionPath(pathname);
  const youActive = connections || YOU_LINKS.some((link) => pathname.startsWith(link.to));

  useEffect(() => setOpen(false), [pathname, search]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('a')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const toggle = () => {
    const rect = buttonRef.current!.getBoundingClientRect();
    setRight(document.documentElement.clientWidth - rect.right - 6);
    setOpen((value) => !value);
  };

  return (
    <>
      <nav className="top-nav glass" aria-label="Primary">
        <Link to="/" className="brand" aria-label="Rem home">
          <span className="brand-mark" aria-hidden="true" />
        </Link>
        <NavLink to="/" end className="nav-link">
          Home
        </NavLink>
        <NavLink to="/search" className="nav-link">
          Search
        </NavLink>
        <NavLink to="/library" className="nav-link">
          Library
        </NavLink>
        {LISTEN_LINKS.map(({ to, label }) => (
          <NavLink key={to} to={to} className="nav-link">
            {label}
          </NavLink>
        ))}
        <button
          ref={buttonRef}
          type="button"
          className="nav-you"
          aria-label="Account and settings"
          aria-expanded={open}
          data-active={youActive || undefined}
          onClick={toggle}
        >
          <UserRound size={18} />
        </button>
      </nav>
      {presence.mounted && (
        <div
          ref={menuRef}
          className="you-menu link-sheet"
          style={{ right }}
          data-closing={presence.closing ? 'true' : undefined}
          inert={presence.closing}
        >
          {YOU_LINKS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={
                (to === '/integrations' ? connections : pathname.startsWith(to)) ? 'page' : undefined
              }
            >
              <Icon size={19} className="nav-icon" />
              {label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
