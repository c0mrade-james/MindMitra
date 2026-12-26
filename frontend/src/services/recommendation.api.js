import axiosInstance from './axiosInstance';

export const recommendationApi = {
  getMy: () => axiosInstance.get('/recommendations/my'),
  getCounselorMatches: (params = {}) => axiosInstance.get('/recommendations/counselors', { params }),
};