import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { venueApi } from '../api/venueApi';
import { VenuesPage } from '../pages/public/VenuesPage';
import { renderWithProviders } from '../test/testUtils';

vi.mock('../api/venueApi', () => ({
  venueApi: {
    listVenues: vi.fn(),
  },
}));

describe('VenuesPage', () => {
  it('renders active venues and handles empty state', async () => {
    venueApi.listVenues.mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 9,
    });

    render(renderWithProviders(<VenuesPage />, { route: '/venues' }));

    await waitFor(() => {
      expect(screen.getByText(/no matching venues found/i)).toBeInTheDocument();
    });
  });

  it('supports search, city filtering, and pagination', async () => {
    const user = userEvent.setup();

    venueApi.listVenues
      .mockResolvedValueOnce({
        items: [
          {
            id: 1,
            owner_id: 2,
            name: 'Break Point Billiards',
            address: '100 Feet Road',
            city: 'Bengaluru',
            open_time: '10:00:00',
            close_time: '23:00:00',
            price_per_hour: '450.00',
            is_active: true,
          },
        ],
        total: 12,
        page: 1,
        page_size: 9,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 2,
            owner_id: 2,
            name: 'Cue & Chalk Lounge',
            address: 'Linking Road',
            city: 'Mumbai',
            open_time: '11:00:00',
            close_time: '23:00:00',
            price_per_hour: '600.00',
            is_active: true,
          },
        ],
        total: 1,
        page: 1,
        page_size: 9,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 3,
            owner_id: 3,
            name: 'Royal Frame Club',
            address: 'Jubilee Hills',
            city: 'Hyderabad',
            open_time: '09:00:00',
            close_time: '22:00:00',
            price_per_hour: '500.00',
            is_active: true,
          },
        ],
        total: 12,
        page: 2,
        page_size: 9,
      });

    render(renderWithProviders(<VenuesPage />, { route: '/venues' }));

    await waitFor(() => {
      expect(screen.getByText('Break Point Billiards')).toBeInTheDocument();
    });

    // Pagination Next click
    await user.click(screen.getByRole('button', { name: /next page/i }));
    await waitFor(() => {
      expect(venueApi.listVenues).toHaveBeenLastCalledWith(
        {
          q: '',
          city: '',
          page: 2,
          page_size: 9,
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    // Search and city filter
    await user.type(screen.getByLabelText(/search by venue name/i), 'Cue');
    await user.type(screen.getByLabelText(/filter by city/i), 'Mumbai');
    await user.click(screen.getByRole('button', { name: /^search$/i }));

    await waitFor(() => {
      expect(venueApi.listVenues).toHaveBeenCalledWith(
        {
          q: 'Cue',
          city: 'Mumbai',
          page: 1,
          page_size: 9,
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
  });
});
