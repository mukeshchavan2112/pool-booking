import { apiClient } from './axios';

export const bookingApi = {
  async createBooking({ table_id, start_time }) {
    const { data } = await apiClient.post('/bookings', { table_id, start_time });
    return data;
  },

  async getMyBookings({ signal } = {}) {
    const { data } = await apiClient.get('/bookings/me', { signal });
    return data;
  },

  async cancelBooking(bookingId) {
    const { data } = await apiClient.delete(`/bookings/${bookingId}`);
    return data;
  },
};
