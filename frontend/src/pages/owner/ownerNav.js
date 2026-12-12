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
      to: venueId ? `/owner/venues/${venueId}/tables` : null,
      label: 'Manage Tables',
      icon: Disc,
      disabled: !venueId,
      hint: 'Select a venue from My Venues to manage tables',
    },
    {
      to: venueId ? `/owner/venues/${venueId}/bookings` : null,
      label: 'Venue Bookings',
      icon: CalendarClock,
      disabled: !venueId,
      hint: 'Select a venue from My Venues to view bookings',
    },
  ];
}
