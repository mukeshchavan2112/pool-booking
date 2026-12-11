import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Layers, MapPin } from 'lucide-react';
import { formatCurrency, formatOperatingTime } from '../../utils/formatters';

export function VenueCard({ venue }) {
  const activeTableCount = Array.isArray(venue.tables)
    ? venue.tables.filter((t) => t.is_active).length
    : null;

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-navy-800 bg-navy-900/80 p-6 transition-all duration-150 hover:border-felt-500/40 hover:bg-navy-900">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold text-white group-hover:text-felt-300 transition-colors">
            {venue.name}
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-navy-700 bg-navy-850 px-2.5 py-0.5 text-xs font-medium text-slate-300">
            <MapPin className="h-3 w-3 text-felt-400" aria-hidden="true" />
            {venue.city}
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-400 line-clamp-2">{venue.address}</p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-felt-400" aria-hidden="true" />
            {formatOperatingTime(venue.open_time)} – {formatOperatingTime(venue.close_time)} IST
          </span>
          {activeTableCount !== null && (
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-felt-400" aria-hidden="true" />
              {activeTableCount} {activeTableCount === 1 ? 'table' : 'tables'}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-navy-800 pt-4">
        <div>
          <span className="text-lg font-bold text-white">
            {formatCurrency(venue.price_per_hour)}
          </span>
          <span className="text-xs text-slate-400"> / hour</span>
        </div>

        <Link
          to={`/venues/${venue.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-felt-600/15 px-3.5 py-2 text-xs font-semibold text-felt-300 transition-colors hover:bg-felt-600 hover:text-white focus:outline-none focus:ring-2 focus:ring-felt-500/70"
        >
          View Slots
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
