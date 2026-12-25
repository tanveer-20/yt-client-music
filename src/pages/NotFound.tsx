import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="page narrow-page not-found-page">
      <h1 className="page-title">Page not found</h1>
      <p className="page-lede">
        This page does not exist or has moved. Go to Home, or search for what you wanted.
      </p>
      <div className="not-found-actions">
        <Link to="/" className="primary-btn">
          Go home
        </Link>
        <Link to="/search" className="secondary-btn">
          <Search size={18} aria-hidden="true" /> Search
        </Link>
      </div>
    </div>
  );
}
