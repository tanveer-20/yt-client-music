import { Link } from 'react-router-dom';

/** Mobile header: the brand only. Navigation lives in the bottom tab bar. */
export function MobileTopBar() {
  return (
    <header className="mobile-top-bar">
      <Link to="/" className="brand" aria-label="Rem home">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">Rem</span>
      </Link>
    </header>
  );
}
