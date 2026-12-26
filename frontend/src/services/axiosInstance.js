import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL;

const axiosInstance = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 20_000,
});

let accessToken = null;
export const setAccessToken = (token) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;

const dispatchAuthEvent = (name, detail) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(detail ? new CustomEvent(name, { detail }) : new Event(name));
};

axiosInstance.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let isRefreshing = false;
let queue = [];

const processQueue = (error, token = null) => {
  queue.forEach((p) => (error ? p.reject(error) : p.resolve(token)));
  queue = [];
};

export const refreshAccessToken = async () => {
  if (isRefreshing) {
    return new Promise((resolve, reject) => {
      queue.push({ resolve, reject });
    });
  }

  isRefreshing = true;
  try {
    const { data } = await axiosInstance.post('/auth/refresh-token');
    const newToken = data.data.accessToken;
    setAccessToken(newToken);
    dispatchAuthEvent('auth:token-refreshed', { token: newToken });
    processQueue(null, newToken);
    return newToken;
  } catch (err) {
    processQueue(err, null);
    setAccessToken(null);
    dispatchAuthEvent('auth:session-expired');
    throw err;
  } finally {
    isRefreshing = false;
  }
};

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/')
    ) {
      originalRequest._retry = true;
      try {
        const token = await refreshAccessToken();
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return axiosInstance(originalRequest);
      } catch (refreshError) {
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
