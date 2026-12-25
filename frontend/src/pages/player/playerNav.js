import { Building2, CalendarDays, Compass, KeyRound, LayoutDashboard } from 'lucide-react';

export function getPlayerSidebarItems(role) {
  const items = [
    { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dashboard/bookings', label: 'My Bookings', icon: CalendarDays },
    { to: '/dashboard/security', label: 'Password & Security', icon: KeyRound },
    { to: '/venues', label: 'Browse Venues', icon: Compass },
  ];

  if (role === 'owner' || role === 'admin') {
    items.push({ to: '/owner', label: 'Owner Portal', icon: Building2 });
  }

  return items;
}
