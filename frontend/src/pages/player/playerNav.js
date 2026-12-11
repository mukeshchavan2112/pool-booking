import { Building2, CalendarDays, Compass, LayoutDashboard } from 'lucide-react';

export function getPlayerSidebarItems(role) {
  const items = [
    { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dashboard/bookings', label: 'My Bookings', icon: CalendarDays },
    { to: '/venues', label: 'Browse Venues', icon: Compass },
  ];

  if (role === 'owner' || role === 'admin') {
    items.push({ to: '/owner', label: 'Owner Portal', icon: Building2 });
  }

  return items;
}
