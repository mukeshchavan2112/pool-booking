import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...', fullScreen = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 ${
        fullScreen ? 'min-h-screen bg-navy-950' : 'py-12'
      }`}
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-8 w-8 animate-spin text-felt-400" aria-hidden="true" />
      <p className="text-sm text-slate-400">{label}</p>
    </div>
  );
}
