import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { getAccessToken, refreshAccessToken } from '../services/axiosInstance';

const SocketContext = createContext(null);
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

const AUTH_ERRORS = new Set([
  'Authentication required',
  'Invalid socket token',
  'User no longer exists',
  'Account suspended',
]);

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const refreshingRef = useRef(false);

  useEffect(() => {
    refreshingRef.current = false;

    if (!user) {
      setSocket((current) => {
        current?.disconnect();
        return null;
      });
      setConnected(false);
      return;
    }

    if (!getAccessToken()) return;

    const newSocket = io(SOCKET_URL, {
      auth: (callback) => callback({ token: getAccessToken() }),
      transports: ['websocket'],
      autoConnect: true,
      maxHttpBufferSize: 5e6,
    });

    const recoverAuth = async () => {
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      try {
        await refreshAccessToken();
        newSocket.disconnect();
        newSocket.connect();
      } catch {
        // refreshAccessToken dispatches auth:session-expired; AuthContext clears the user.
      } finally {
        refreshingRef.current = false;
      }
    };

    newSocket.on('connect', () => {
      setConnected(true);
    });

    newSocket.on('disconnect', () => {
      setConnected(false);
    });

    newSocket.on('connect_error', (err) => {
      if (AUTH_ERRORS.has(err.message)) {
        recoverAuth();
      }
    });

    setSocket(newSocket);

    return () => {
      newSocket.off();
      newSocket.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket, connected }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
};
