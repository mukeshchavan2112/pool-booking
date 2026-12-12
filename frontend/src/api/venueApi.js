import { apiClient } from './axios';

export const venueApi = {
  async listVenues({ city, q, page = 1, page_size = 10 } = {}, { signal } = {}) {
    const params = { page, page_size };
    if (city && city.trim()) params.city = city.trim();
    if (q && q.trim()) params.q = q.trim();
    const { data } = await apiClient.get('/venues', { params, signal });
    return data;
  },

  async listMyVenues({ page = 1, page_size = 10 } = {}, { signal } = {}) {
    const { data } = await apiClient.get('/venues/me', {
      params: { page, page_size },
      signal,
    });
    return data;
  },

  async getMyVenueDetail(venueId, { signal } = {}) {
    const { data } = await apiClient.get(`/venues/me/${venueId}`, { signal });
    return data;
  },

  async getVenueDetail(venueId, { signal } = {}) {
    const { data } = await apiClient.get(`/venues/${venueId}`, { signal });
    return data;
  },

  async createVenue(payload) {
    const { owner_id: _ignored, ...cleanPayload } = payload;
    const { data } = await apiClient.post('/venues', cleanPayload);
    return data;
  },

  async updateVenue(venueId, payload) {
    const { owner_id: _ignored, ...cleanPayload } = payload;
    const { data } = await apiClient.patch(`/venues/${venueId}`, cleanPayload);
    return data;
  },

  async addPoolTable(venueId, payload) {
    const { data } = await apiClient.post(`/venues/${venueId}/tables`, payload);
    return data;
  },

  async getVenueBookings(venueId, { date, page = 1, page_size = 10 } = {}, { signal } = {}) {
    const params = { page, page_size };
    if (date) params.date = date;
    const { data } = await apiClient.get(`/venues/${venueId}/bookings`, { params, signal });
    return data;
  },
};
