import { io } from 'socket.io-client';

export const SERVER = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:4000' : window.location.origin);

export const socket = io(SERVER);

export const clientId = (() => {
  let value = localStorage.getItem('ipl_cid');
  if (!value) {
    value = crypto.randomUUID();
    localStorage.setItem('ipl_cid', value);
  }
  return value;
})();
