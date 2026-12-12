import { apiClient } from './axios';

export const adminApi = {
  async listUsers({ page = 1, page_size = 10 } = {}, { signal } = {}) {
    const { data } = await apiClient.get('/admin/users', {
      params: { page, page_size },
      signal,
    });
    return data;
  },

  async listBookings({ date, page = 1, page_size = 10 } = {}, { signal } = {}) {
    const params = { page, page_size };
    if (date) params.date = date;
    const { data } = await apiClient.get('/admin/bookings', { params, signal });
    return data;
  },

  async deactivateVenue(venueId) {
    const { data } = await apiClient.patch(`/admin/venues/${venueId}/deactivate`);
    return data;
  },

  async deactivateUser(userId) {
    const { data } = await apiClient.patch(`/admin/users/${userId}/deactivate`);
    return data;
  },
};
