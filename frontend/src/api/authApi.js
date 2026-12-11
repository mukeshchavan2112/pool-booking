import { apiClient } from './axios';

export const authApi = {
  async loginWithGoogle(idToken) {
    const { data } = await apiClient.post('/auth/google', { id_token: idToken });
    return data;
  },

  async getMe() {
    const { data } = await apiClient.get('/me');
    return data;
  },

  async becomeOwner() {
    const { data } = await apiClient.post('/me/become-owner');
    return data;
  },
};
