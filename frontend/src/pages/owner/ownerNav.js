import {
  Building2,
  CalendarClock,
  Disc,
  LayoutDashboard,
  PlusCircle,
} from 'lucide-react';

export function getOwnerSidebarItems(venueId = null) {
  return [
    { to: '/owner', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/owner/venues', label: 'My Venues', icon: Building2, end: true },
    { to: '/owner/venues/new', label: 'Add Venue', icon: PlusCircle },
    {
      to: venueId ? `/owner/venues/${venueId}/tables` : '/owner/venues',
      label: 'Manage Tables',
      icon: Disc,
    },
    {
      to: venueId ? `/owner/venues/${venueId}/bookings` : '/owner/venues',
      label: 'Venue Bookings',
      icon: CalendarClock,
    },
  ];
}
