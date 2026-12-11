import { CheckCircle2, Shield, UserCheck, XCircle } from 'lucide-react';

const STATUS_MAP = {
  confirmed: {
    label: 'Confirmed',
    classes: 'border-felt-500/40 bg-felt-500/10 text-felt-300',
    Icon: CheckCircle2,
  },
  cancelled: {
    label: 'Cancelled',
    classes: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    Icon: XCircle,
  },
  active: {
    label: 'Active',
    classes: 'border-felt-500/40 bg-felt-500/10 text-felt-300',
    Icon: CheckCircle2,
  },
  inactive: {
    label: 'Inactive',
    classes: 'border-slate-600/60 bg-slate-800/60 text-slate-300',
    Icon: XCircle,
  },
  player: {
    label: 'Player',
    classes: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    Icon: UserCheck,
  },
  owner: {
    label: 'Owner',
    classes: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    Icon: UserCheck,
  },
  admin: {
    label: 'Admin',
    classes: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
    Icon: Shield,
  },
};

export function StatusBadge({ status, label: customLabel }) {
  const key = String(status || '').toLowerCase();
  const config = STATUS_MAP[key] || {
    label: customLabel || status,
    classes: 'border-navy-700 bg-navy-800 text-slate-300',
    Icon: CheckCircle2,
  };
  const { Icon } = config;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{customLabel || config.label}</span>
    </span>
  );
}
