import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSocket } from '../../contexts/SocketContext';
import { useAuth } from '../../contexts/AuthContext';
import { appointmentApi } from '../../services/appointment.api';
import axiosInstance from '../../services/axiosInstance';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const SessionPage = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { socket } = useSocket();
  const { user } = useAuth();
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const pcInitRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingIceRef = useRef([]);
  const iceServersRef = useRef(DEFAULT_ICE_SERVERS);
  const [appointment, setAppointment] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [peerLeft, setPeerLeft] = useState(false);
  const [connState, setConnState] = useState('new');
  const [mediaError, setMediaError] = useState('');

  const isCounselor = Boolean(
    appointment && user
    && String(user._id) === String(appointment.counselor._id || appointment.counselor)
  );

  useEffect(() => {
    appointmentApi.getBySession(sessionId)
      .then((res) => setAppointment(res.data.data))
      .catch(() => {
        alert('Session not found or you are not a participant');
        navigate(-1);
      });
  }, [sessionId, navigate]);

  // Fetch ICE servers (STUN + TURN) from the backend so calls work across
  // different networks, not just devices on the same Wi-Fi.
  useEffect(() => {
    let cancelled = false;
    axiosInstance.get('/ice-servers')
      .then((res) => {
        const servers = res.data?.data;
        if (!cancelled && Array.isArray(servers) && servers.length > 0) {
          iceServersRef.current = servers;
        }
      })
      .catch(() => {
        // Keep default STUN servers.
      });
    return () => { cancelled = true; };
  }, []);

  const getOtherUserId = useCallback(() => {
    if (!appointment || !user) return null;
    const studentId = appointment.student._id || appointment.student;
    const counselorId = appointment.counselor._id || appointment.counselor;
    return String(studentId) === String(user._id) ? counselorId : studentId;
  }, [appointment, user]);

  const flushPendingIce = useCallback(async (pc) => {
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.warn('[SessionPage] Failed to add queued ICE candidate', err);
      }
    }
  }, []);

  const closePeerConnectionOnly = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      try {
        pcRef.current.close();
      } catch {
        // Ignore close errors.
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  }, []);

  const stopTracksAndClosePeer = useCallback(() => {
    closePeerConnectionOnly();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  }, [closePeerConnectionOnly]);

  const ensurePeerConnection = useCallback(async () => {
    if (pcRef.current && pcRef.current.signalingState !== 'closed') {
      return pcRef.current;
    }
    if (pcInitRef.current) return pcInitRef.current;

    pcInitRef.current = (async () => {
      let stream = localStreamRef.current;
      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          } catch {
            setMediaError('Could not access camera or microphone. Please allow permissions and try again.');
            setConnState('failed');
            throw new Error('Media access denied');
          }
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      }
      setMediaError('');

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (evt) => {
        if (!evt.candidate || !socket) return;
        const other = getOtherUserId();
        if (other) {
          socket.emit('webrtc:ice', { targetUserId: other, candidate: evt.candidate });
        }
      };

      pc.ontrack = (evt) => {
        const el = remoteVideoRef.current;
        if (!el) return;
        if (evt.streams && evt.streams[0]) {
          el.srcObject = evt.streams[0];
        } else {
          if (!el.srcObject) el.srcObject = new MediaStream();
          el.srcObject.addTrack(evt.track);
        }
        const playPromise = el.play?.();
        if (playPromise?.catch) playPromise.catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        setConnState(pc.connectionState);
      };

      return pc;
    })();

    try {
      return await pcInitRef.current;
    } finally {
      pcInitRef.current = null;
    }
  }, [getOtherUserId, socket]);

  const createOfferAndSend = useCallback(async () => {
    const target = getOtherUserId();
    if (!target || !socket) return;
    try {
      const pc = await ensurePeerConnection();
      if (pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:offer', { targetUserId: target, offer: pc.localDescription });
    } catch (err) {
      console.error('[SessionPage] Failed to create offer', err);
    }
  }, [ensurePeerConnection, getOtherUserId, socket]);

  // Socket signaling + session room membership
  useEffect(() => {
    if (!socket || !appointment) return undefined;

    const joinSession = () => {
      socket.emit('session:join', { sessionId });
    };

    const handleSessionJoined = ({ iceServers }) => {
      if (Array.isArray(iceServers) && iceServers.length > 0) {
        iceServersRef.current = iceServers;
      }
    };

    const handleSessionReady = async () => {
      setPeerLeft(false);
      setSessionReady(true);
      setConnState('connecting');
      try {
        if (isCounselor) {
          // Counselor always initiates a fresh offer for this negotiation.
          closePeerConnectionOnly();
          await ensurePeerConnection();
          await createOfferAndSend();
        } else {
          await ensurePeerConnection();
        }
      } catch (err) {
        console.error('[SessionPage] Failed to prepare peer connection', err);
      }
    };

    const handlePeerLeft = () => {
      setPeerLeft(true);
      setSessionReady(false);
      setConnState('disconnected');
      closePeerConnectionOnly();
    };

    const handleOffer = async ({ fromUserId, offer }) => {
      if (!offer) return;
      try {
        const pc = await ensurePeerConnection();
        if (pc.signalingState !== 'stable') {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        const target = fromUserId || getOtherUserId();
        if (target) {
          socket.emit('webrtc:answer', { targetUserId: target, answer: pc.localDescription });
        }
      } catch (err) {
        console.error('[SessionPage] Failed to handle offer', err);
      }
    };

    const handleAnswer = async ({ answer }) => {
      const pc = pcRef.current;
      if (!pc || !answer) return;
      try {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushPendingIce(pc);
      } catch (err) {
        console.error('[SessionPage] Failed to handle answer', err);
      }
    };

    const handleIce = async ({ candidate }) => {
      if (!candidate) return;
      const ice = new RTCIceCandidate(candidate);
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingIceRef.current.push(ice);
        return;
      }
      try {
        await pc.addIceCandidate(ice);
      } catch (err) {
        console.warn('[SessionPage] Failed to add ICE candidate', err);
      }
    };

    const handleSessionError = ({ message }) => {
      setMediaError(message || 'Session error');
    };

    socket.on('connect', joinSession);
    socket.on('session:joined', handleSessionJoined);
    socket.on('session:ready', handleSessionReady);
    socket.on('session:peer-left', handlePeerLeft);
    socket.on('session:error', handleSessionError);
    socket.on('webrtc:offer', handleOffer);
    socket.on('webrtc:answer', handleAnswer);
    socket.on('webrtc:ice', handleIce);

    if (socket.connected) joinSession();

    return () => {
      socket.off('connect', joinSession);
      socket.off('session:joined', handleSessionJoined);
      socket.off('session:ready', handleSessionReady);
      socket.off('session:peer-left', handlePeerLeft);
      socket.off('session:error', handleSessionError);
      socket.off('webrtc:offer', handleOffer);
      socket.off('webrtc:answer', handleAnswer);
      socket.off('webrtc:ice', handleIce);
    };
  }, [
    socket, appointment, sessionId, isCounselor,
    ensurePeerConnection, createOfferAndSend, closePeerConnectionOnly,
    flushPendingIce, getOtherUserId,
  ]);

  // Start the camera preview / peer connection as soon as the session loads.
  useEffect(() => {
    if (!appointment) return;
    ensurePeerConnection().catch(() => {});
  }, [appointment, ensurePeerConnection]);

  // Full cleanup on any exit path.
  useEffect(() => {
    return () => {
      stopTracksAndClosePeer();
      if (socket && sessionId) {
        socket.emit('session:leave', { sessionId });
      }
    };
  }, [socket, sessionId, stopTracksAndClosePeer]);

  const handleEnd = async () => {
    try {
      if (!appointment) return;
      await appointmentApi.complete(appointment._id);
      stopTracksAndClosePeer();
      if (socket && sessionId) socket.emit('session:leave', { sessionId });
      if (user?.role === 'counselor') navigate('/dashboard/counselor/appointments');
      else navigate('/dashboard/student/appointments');
    } catch {
      alert('Failed to end session');
    }
  };

  const handleRetry = async () => {
    setConnState('connecting');
    closePeerConnectionOnly();
    try {
      await ensurePeerConnection();
      if (isCounselor) await createOfferAndSend();
    } catch {
      // Error message is set by ensurePeerConnection.
    }
  };

  const statusLabel = mediaError
    ? mediaError
    : peerLeft
      ? 'Other participant disconnected — waiting for them to rejoin…'
      : connState === 'connected'
        ? 'Connected'
        : connState === 'failed'
          ? 'Connection failed'
          : connState === 'disconnected'
            ? 'Connection lost'
            : sessionReady
              ? 'Connecting…'
              : 'Waiting for the other participant to join…';

  const badgeClass = mediaError || connState === 'failed' || connState === 'disconnected'
    ? 'badge-error'
    : connState === 'connected'
      ? 'badge-success'
      : 'badge-warning';

  return (
    <div className="max-w-4xl mx-auto py-8 px-4">
      <h1 className="font-display text-xl font-semibold text-teal-900 dark:text-sage-100 mb-4">Counseling session</h1>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`badge ${badgeClass}`}>{statusLabel}</span>
        {(connState === 'failed' || connState === 'disconnected') && (
          <button onClick={handleRetry} className="btn btn-ghost btn-sm">Retry connection</button>
        )}
        <button onClick={handleEnd} className="btn btn-ghost btn-sm">End session</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-ink-800 dark:ring-1 dark:ring-white/[0.06] rounded-xl p-4 shadow-card dark:shadow-none">
          <p className="text-sm text-teal-700 dark:text-sage-300 mb-2">Your camera</p>
          <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-64 bg-black rounded-lg object-cover" />
        </div>
        <div className="bg-white dark:bg-ink-800 dark:ring-1 dark:ring-white/[0.06] rounded-xl p-4 shadow-card dark:shadow-none relative">
          <p className="text-sm text-teal-700 dark:text-sage-300 mb-2">Remote</p>
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-64 bg-black rounded-lg object-cover" />
          {peerLeft && (
            <div className="absolute inset-0 mt-9 flex items-center justify-center bg-black/50 rounded-lg">
              <p className="text-white text-sm">Other participant has left the session</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SessionPage;
