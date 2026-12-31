import { io } from 'socket.io-client'

/**
 * Opens the Socket.IO connection. The backend authenticates the handshake with the
 * same httpOnly cookie used for REST calls and puts each user in a private room,
 * so we only ever receive our own `notification` events.
 */
export function connectSocket({ onNotification, onStatus }) {
  const url = import.meta.env.VITE_SOCKET_URL || undefined // undefined => page origin (proxied in dev)
  const socket = io(url, { withCredentials: true, transports: ['websocket', 'polling'], reconnectionDelayMax: 10000 })
  socket.on('connect', () => onStatus?.('connected'))
  socket.on('disconnect', () => onStatus?.('disconnected'))
  socket.on('connect_error', () => onStatus?.('error'))
  socket.on('notification', (n) => onNotification?.(n))
  return () => socket.disconnect()
}
