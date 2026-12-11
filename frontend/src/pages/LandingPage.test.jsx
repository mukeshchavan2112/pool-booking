import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { venueApi } from '../api/venueApi';
import { LandingPage } from '../pages/public/LandingPage';
import { renderWithProviders } from '../test/testUtils';

vi.mock('../api/venueApi', () => ({
  venueApi: {
    listVenues: vi.fn(),
  },
}));

describe('LandingPage', () => {
  it('renders hero, how-it-works, and featured venues from backend', async () => {
    venueApi.listVenues.mockResolvedValue({
      items: [
        {
          id: 1,
          owner_id: 2,
          name: 'Break Point Billiards',
          address: '100 Feet Road, Indiranagar',
          city: 'Bengaluru',
          open_time: '10:00:00',
          close_time: '23:00:00',
          price_per_hour: '450.00',
          is_active: true,
        },
      ],
      total: 1,
      page: 1,
      page_size: 3,
    });

    render(renderWithProviders(<LandingPage />));

    expect(
      screen.getByRole('heading', { name: /book your pool table in seconds/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/how cueslot works/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Break Point Billiards')).toBeInTheDocument();
    });
    expect(screen.getByText('Bengaluru')).toBeInTheDocument();
  });
});
