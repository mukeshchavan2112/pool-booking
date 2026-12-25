import { Mail, ShieldCheck } from 'lucide-react';
import { PasswordManagementCard } from '../../components/auth/PasswordManagementCard';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { getPlayerSidebarItems } from './playerNav';

export function AccountSecurityPage() {
  const { user } = useAuth();

  return (
    <DashboardLayout
      sidebarTitle="Player Menu"
      sidebarItems={getPlayerSidebarItems(user?.role)}
    >
      <div className="space-y-8">
        <PageHeader
          title="Password & Security"
          subtitle="Manage your CueSlot sign-in methods and password credentials."
        />

        <div className="rounded-2xl border border-navy-800 bg-navy-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">{user?.name}</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {user?.email}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <StatusBadge status={user?.role} />
              {user?.email_verified && (
                <span className="inline-flex items-center gap-1 rounded-full border border-felt-500/30 bg-felt-950/40 px-2.5 py-0.5 text-xs font-medium text-felt-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Email verified
                </span>
              )}
            </div>
          </div>
        </div>

        <PasswordManagementCard />
      </div>
    </DashboardLayout>
  );
}
