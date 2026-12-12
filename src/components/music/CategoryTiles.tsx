import { useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const GENRES = [
  'Pop',
  'Hip-Hop',
  'Rock',
  'R&B',
  'Electronic',
  'Jazz',
  'Classical',
  'Indie',
  'Latin',
  'K-Pop',
  'Country',
  'Metal',
];

/** Genres as a compact index, like the labels on a bar's record bins. */
export function CategoryTiles() {
  const navigate = useNavigate();

  return (
    <ul className="genre-index">
      {GENRES.map((label) => (
        <li key={label}>
          <button
            type="button"
            className="genre-row"
            onClick={() => navigate(`/search?q=${encodeURIComponent(label)}`)}
          >
            <span>{label}</span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
