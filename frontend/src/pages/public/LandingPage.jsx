import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { SkeletonList } from '../../components/common/SkeletonLoader';
import { VenueCard } from '../../components/venues/VenueCard';
import { useAuth } from '../../hooks/useAuth';
import { PublicLayout } from '../../layouts/PublicLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Discover a Venue',
    description:
      'Browse active pool halls and snooker clubs by city or venue name with transparent hourly pricing.',
  },
  {
    step: '02',
    title: 'Pick Table & Hour Slot',
    description:
      'Choose an 8-ball, 9-ball, or snooker table and view live one-hour availability in India Standard Time.',
  },
  {
    step: '03',
    title: 'Confirm & Play',
    description:
      'Lock in your slot instantly with database-enforced conflict protection and manage cancellations anytime.',
  },
];

const HIGHLIGHTS = [
  {
    icon: Clock,
    title: 'Live Hour-Aligned Slots',
    description:
      'Availability is calculated dynamically against confirmed bookings and local operating hours.',
  },
  {
    icon: ShieldCheck,
    title: 'Atomic Conflict Protection',
    description:
      'Every slot reservation is backed by PostgreSQL uniqueness guarantees so two players never double-book.',
  },
  {
    icon: CalendarCheck,
    title: 'Flexible Self-Service',
    description:
      'Track upcoming reservations with locked-in booking prices and cancel up to one hour before play.',
  },
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const [featuredVenues, setFeaturedVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const loadFeaturedVenues = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await venueApi.listVenues(
        { page: 1, page_size: 3 },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setFeaturedVenues(data.items || []);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load featured venues.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadFeaturedVenues();
    return () => abortRef.current?.abort();
  }, [loadFeaturedVenues]);

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-navy-800 bg-navy-950">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.12),_transparent_60%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-felt-500/30 bg-felt-500/10 px-3.5 py-1 text-xs font-semibold text-felt-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Precision Pool & Snooker Reservations
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Book Your Pool Table in Seconds.{' '}
              <span className="text-felt-400">Zero Double Bookings.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              CueSlot connects players with top 8-ball, 9-ball, and snooker venues across India.
              Check live hourly slot availability, reserve your table with locked-in pricing, and
              walk straight to the felt.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to="/venues">
                <Button size="lg">
                  Explore Venues
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link to={isAuthenticated ? '/dashboard' : '/login'}>
                <Button variant="secondary" size="lg">
                  {isAuthenticated ? 'Go to Dashboard' : 'Sign in with Google'}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* How Booking Works */}
      <section className="border-b border-navy-800 bg-navy-900/40 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              How CueSlot Works
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              From finding your nearest club to racking the balls in three straightforward steps.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-navy-800 bg-navy-900/80 p-6"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-felt-500/15 text-sm font-bold text-felt-400">
                  {item.step}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="border-b border-navy-800 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-3">
            {HIGHLIGHTS.map((highlight) => {
              const Icon = highlight.icon;
              return (
                <div
                  key={highlight.title}
                  className="rounded-2xl border border-navy-800 bg-navy-900/60 p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-felt-500/15 text-felt-400">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">
                    {highlight.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {highlight.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Venues */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Featured Venues
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Active clubs currently accepting hourly table bookings.
              </p>
            </div>
            <Link
              to="/venues"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-felt-400 hover:text-felt-300"
            >
              Browse all venues
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8">
            {loading ? (
              <SkeletonList count={3} />
            ) : error ? (
              <ErrorState
                title="Unable to load venues"
                message={error}
                onRetry={loadFeaturedVenues}
              />
            ) : featuredVenues.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title="No active venues yet"
                description="Check back soon as new pool and snooker venues join the platform."
              />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {featuredVenues.map((venue) => (
                  <VenueCard key={venue.id} venue={venue} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
