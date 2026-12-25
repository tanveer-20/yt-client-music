import { useNavigate } from 'react-router-dom';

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

/** Genres to start from; each one opens a search. */
export function CategoryTiles() {
  const navigate = useNavigate();

  return (
    <ul className="genre-index">
      {GENRES.map((label) => (
        <li key={label}>
          <button
            type="button"
            className="genre-tile surface"
            onClick={() => navigate(`/search?q=${encodeURIComponent(label)}`)}
          >
            {label}
          </button>
        </li>
      ))}
    </ul>
  );
}
