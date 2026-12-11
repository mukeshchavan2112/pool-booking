import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '../components/common/Button';
import { PublicLayout } from '../layouts/PublicLayout';

export function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-800 text-felt-400">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="mt-6 text-3xl font-bold text-white">Page Not Found</h1>
        <p className="mt-2 text-sm text-slate-400">
          The page you are looking for does not exist or has been moved.
        </p>
        <div className="mt-6 flex gap-3">
          <Link to="/">
            <Button>Back to Home</Button>
          </Link>
          <Link to="/venues">
            <Button variant="secondary">Browse Venues</Button>
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}
