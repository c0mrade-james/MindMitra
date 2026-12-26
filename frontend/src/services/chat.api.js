import axiosInstance, { getAccessToken, refreshAccessToken } from './axiosInstance';

const API_URL = import.meta.env.VITE_API_URL;

export const chatApi = {
  sendMessage: (message, sessionId) => axiosInstance.post('/chat/message', { message, sessionId }),
  getHistory: (sessionId) => axiosInstance.get(`/chat/history/${sessionId}`),
  getSessions: () => axiosInstance.get('/chat/sessions'),

  streamMessage: (message, sessionId, { onChunk, onDone, onError, onStart } = {}, extra = {}) => {
    const controller = new AbortController();

    (async () => {
      try {
        const sendRequest = (token) => fetch(`${API_URL}/chat/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: 'include',
          body: JSON.stringify({ message, sessionId, ...extra }),
          signal: controller.signal,
        });

        let res = await sendRequest(getAccessToken());
        if (res.status === 401) {
          const token = await refreshAccessToken();
          res = await sendRequest(token);
        }

        if (!res.ok) {
          const err = await res.json().catch(() => ({ message: 'Stream request failed' }));
          onError?.(err.message || 'Failed to start stream');
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;

            try {
              const event = JSON.parse(jsonStr);
              if (event.type === 'start') onStart?.(event);
              else if (event.type === 'chunk') onChunk?.(event);
              else if (event.type === 'done') onDone?.(event);
              else if (event.type === 'error') onError?.(event.message);
            } catch {
              // Skip malformed SSE lines.
            }
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          onError?.(err.message || 'Stream failed');
        }
      }
    })();

    return controller;
  },
};
