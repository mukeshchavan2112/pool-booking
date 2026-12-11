import { Building2, CalendarDays, LayoutDashboard, Users } from 'lucide-react';

export const ADMIN_SIDEBAR_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarDays },
  { to: '/admin/venues', label: 'Venue Management', icon: Building2 },
];
