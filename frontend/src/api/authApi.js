import { apiClient } from './axios';

export const authApi = {
  async loginWithGoogle(idToken) {
    const { data } = await apiClient.post('/auth/google', { id_token: idToken });
    return data;
  },

  async loginWithPassword({ email, password }) {
    const { data } = await apiClient.post('/auth/login', { email, password });
    return data;
  },

  async signup({ name, email, password }) {
    const { data } = await apiClient.post('/auth/signup', { name, email, password });
    return data;
  },

  async verifyEmail(token) {
    const { data } = await apiClient.post('/auth/verify-email', { token });
    return data;
  },

  async resendVerification(email) {
    const { data } = await apiClient.post('/auth/resend-verification', { email });
    return data;
  },

  async forgotPassword(email) {
    const { data } = await apiClient.post('/auth/forgot-password', { email });
    return data;
  },

  async resetPassword({ token, newPassword }) {
    const { data } = await apiClient.post('/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return data;
  },

  async setOrChangePassword({ currentPassword, newPassword }) {
    const payload = { new_password: newPassword };
    if (currentPassword) {
      payload.current_password = currentPassword;
    }
    const { data } = await apiClient.post('/me/password', payload);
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
