import { apiClient } from './axios';

export const tableApi = {
  async getTableAvailability(tableId, date, { signal } = {}) {
    const { data } = await apiClient.get(`/tables/${tableId}/availability`, {
      params: { date },
      signal,
    });
    return data;
  },

  async deactivateTable(tableId) {
    const { data } = await apiClient.delete(`/tables/${tableId}`);
    return data;
  },
};
