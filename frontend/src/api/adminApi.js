import { apiClient } from './axios';

export const adminApi = {
  async listUsers({ page = 1, page_size = 10 } = {}) {
    const { data } = await apiClient.get('/admin/users', {
      params: { page, page_size },
    });
    return data;
  },

  async listBookings({ date, page = 1, page_size = 10 } = {}) {
    const params = { page, page_size };
    if (date) params.date = date;
    const { data } = await apiClient.get('/admin/bookings', { params });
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
