import { apiClient } from './axios';

export const venueApi = {
  async listVenues({ city, q, page = 1, page_size = 10 } = {}) {
    const params = { page, page_size };
    if (city && city.trim()) params.city = city.trim();
    if (q && q.trim()) params.q = q.trim();
    const { data } = await apiClient.get('/venues', { params });
    return data;
  },

  async listAllActiveVenues() {
    const pageSize = 50;
    let page = 1;
    let allItems = [];
    let total = 0;

    do {
      const res = await venueApi.listVenues({ page, page_size: pageSize });
      allItems = allItems.concat(res.items || []);
      total = res.total || 0;
      page += 1;
    } while (allItems.length < total && page <= 20);

    return allItems;
  },

  async getVenueDetail(venueId) {
    const { data } = await apiClient.get(`/venues/${venueId}`);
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

  async getVenueBookings(venueId, { date, page = 1, page_size = 10 } = {}) {
    const params = { page, page_size };
    if (date) params.date = date;
    const { data } = await apiClient.get(`/venues/${venueId}/bookings`, { params });
    return data;
  },
};
