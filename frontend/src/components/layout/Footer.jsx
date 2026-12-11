import { Link } from 'react-router-dom';
import { CircleDot } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-navy-800 bg-navy-950 py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div>
          <Link to="/" className="flex items-center gap-2 text-base font-bold text-white">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-felt-600 text-white">
              <CircleDot className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>CueSlot</span>
          </Link>
          <p className="mt-2 text-xs text-slate-400">
            Instant one-hour pool, 9-ball, and snooker table reservations across India.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-sm text-slate-400" aria-label="Footer">
          <Link to="/venues" className="hover:text-felt-300 transition-colors">
            Explore Venues
          </Link>
          <Link to="/login" className="hover:text-felt-300 transition-colors">
            Sign In
          </Link>
          <Link to="/dashboard" className="hover:text-felt-300 transition-colors">
            Player Dashboard
          </Link>
        </nav>
      </div>
    </footer>
  );
}
