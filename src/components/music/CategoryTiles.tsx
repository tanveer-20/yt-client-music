import { useNavigate } from 'react-router-dom';
import {
  AudioWaveform,
  Disc3,
  Drum,
  Flame,
  Guitar,
  Heart,
  Mic,
  Piano,
  Sparkles,
  Star,
  Sun,
  Wheat,
  type LucideIcon,
} from 'lucide-react';

/** Each genre has its own colour (set in search.css by id) and a drawing. */
const GENRES: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: 'pop', label: 'Pop', icon: Sparkles },
  { id: 'hiphop', label: 'Hip-Hop', icon: Mic },
  { id: 'rock', label: 'Rock', icon: Guitar },
  { id: 'rnb', label: 'R&B', icon: Heart },
  { id: 'electronic', label: 'Electronic', icon: AudioWaveform },
  { id: 'jazz', label: 'Jazz', icon: Drum },
  { id: 'classical', label: 'Classical', icon: Piano },
  { id: 'indie', label: 'Indie', icon: Disc3 },
  { id: 'latin', label: 'Latin', icon: Sun },
  { id: 'kpop', label: 'K-Pop', icon: Star },
  { id: 'country', label: 'Country', icon: Wheat },
  { id: 'metal', label: 'Metal', icon: Flame },
];

/** Genres to start from; each one opens a search. */
export function CategoryTiles() {
  const navigate = useNavigate();

  return (
    <ul className="genre-index">
      {GENRES.map(({ id, label, icon: Icon }) => (
        <li key={id}>
          <button
            type="button"
            className="genre-tile"
            data-genre={id}
            onClick={() => navigate(`/search?q=${encodeURIComponent(label)}`)}
          >
            <span className="genre-name">{label}</span>
            <Icon className="genre-art" aria-hidden="true" strokeWidth={1.6} />
          </button>
        </li>
      ))}
    </ul>
  );
}
