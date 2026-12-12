import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { tableApi } from '../api/tableApi';
import { venueApi } from '../api/venueApi';
import { OwnerCreateVenuePage } from '../pages/owner/OwnerCreateVenuePage';
import { OwnerTablesPage } from '../pages/owner/OwnerTablesPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/venueApi', () => ({
  venueApi: {
    createVenue: vi.fn(),
    getMyVenueDetail: vi.fn(),
    addPoolTable: vi.fn(),
  },
}));
vi.mock('../api/tableApi', () => ({
  tableApi: {
    deactivateTable: vi.fn(),
  },
}));

const OWNER_AUTH = makeAuthValue({
  user: { id: 2, name: 'Rohan', email: 'rohan@cue.in', role: 'owner' },
  token: 'owner-jwt',
  isAuthenticated: true,
});

describe('Owner Venue Creation & Table Management', () => {
  it('submits create venue form without owner_id', async () => {
    const user = userEvent.setup();
    venueApi.createVenue.mockResolvedValue({ id: 7, name: 'Cue Club' });
    venueApi.getMyVenueDetail.mockResolvedValue({
      id: 7,
      name: 'Cue Club',
      is_active: true,
      tables: [],
    });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/owner/venues/new" element={<OwnerCreateVenuePage />} />
          <Route path="/owner/venues/:venueId/tables" element={<OwnerTablesPage />} />
        </Routes>,
        { route: '/owner/venues/new', authValue: OWNER_AUTH }
      )
    );

    await user.type(screen.getByLabelText(/venue name/i), 'Cue Club');
    await user.type(screen.getByLabelText(/address/i), 'MG Road');
    await user.type(screen.getByLabelText(/city/i), 'Bengaluru');

    await user.click(screen.getByRole('button', { name: /create venue/i }));

    await waitFor(() => {
      expect(venueApi.createVenue).toHaveBeenCalledWith({
        name: 'Cue Club',
        address: 'MG Road',
        city: 'Bengaluru',
        open_time: '10:00:00',
        close_time: '22:00:00',
        price_per_hour: '450.00',
      });
    });
  });

  it('allows owner to add and soft-deactivate pool tables', async () => {
    const user = userEvent.setup();
    venueApi.getMyVenueDetail
      .mockResolvedValueOnce({
        id: 7,
        name: 'Cue Club',
        is_active: true,
        tables: [{ id: 11, venue_id: 7, label: 'Table 1', game_type: '8-ball', is_active: true }],
      })
      .mockResolvedValueOnce({
        id: 7,
        name: 'Cue Club',
        is_active: true,
        tables: [
          { id: 11, venue_id: 7, label: 'Table 1', game_type: '8-ball', is_active: true },
          { id: 12, venue_id: 7, label: 'Snooker VIP', game_type: 'snooker', is_active: true },
        ],
      })
      .mockResolvedValueOnce({
        id: 7,
        name: 'Cue Club',
        is_active: true,
        tables: [{ id: 12, venue_id: 7, label: 'Snooker VIP', game_type: 'snooker', is_active: true }],
      });
    venueApi.addPoolTable.mockResolvedValue({
      id: 12,
      venue_id: 7,
      label: 'Snooker VIP',
      game_type: 'snooker',
      is_active: true,
    });
    tableApi.deactivateTable.mockResolvedValue({ id: 11, is_active: false });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/owner/venues/:venueId/tables" element={<OwnerTablesPage />} />
        </Routes>,
        { route: '/owner/venues/7/tables', authValue: OWNER_AUTH }
      )
    );

    await waitFor(() => {
      expect(screen.getByText('Table 1')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/table label/i), 'Snooker VIP');
    await user.selectOptions(screen.getByLabelText(/game type/i), 'snooker');
    await user.click(screen.getByRole('button', { name: /add table/i }));

    await waitFor(() => {
      expect(venueApi.addPoolTable).toHaveBeenCalledWith('7', {
        label: 'Snooker VIP',
        game_type: 'snooker',
      });
    });

    await user.click(screen.getByRole('button', { name: /deactivate table 1/i }));
    await user.click(screen.getByRole('button', { name: /deactivate table$/i }));

    await waitFor(() => {
      expect(tableApi.deactivateTable).toHaveBeenCalledWith(11);
    });
  });
});
