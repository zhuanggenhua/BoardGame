const CLIENT_ID_KEY = 'web.online.client-id';
const REQUEST_TIMEOUT_MS = 10_000;

export class OnlineClient extends EventTarget {
  #socket = null;
  #pending = new Map();
  #requestNumber = 0;
  #connectPromise = null;
  #keepConnected = false;
  #retry = null;
  #retryDelay = 500;
  #registration = null;
  #storage;

  constructor({ playerName, url = new URL('/ws', globalThis.location.href), storage = globalThis.localStorage } = {}) {
    super();
    const endpoint = new URL(url);
    if (endpoint.protocol === 'http:') endpoint.protocol = 'ws:';
    if (endpoint.protocol === 'https:') endpoint.protocol = 'wss:';
    this.url = endpoint;
    this.playerName = playerName;
    this.#storage = storage;
    this.clientId = storage?.getItem(CLIENT_ID_KEY) ?? undefined;
    this.room = null;
    this.match = null;
  }

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  #receive({ data }) {
    const message = JSON.parse(data);
    if (message.type === 'user_registered') {
      this.clientId = message.clientId;
      this.#storage?.setItem(CLIENT_ID_KEY, message.clientId);
      this.#registration = message;
      if (this.room?.roomId !== message.roomId) {
        this.room = null;
        this.match = null;
      }
    }
    if (message.type === 'room_state') this.room = message;
    if (message.type === 'match_snapshot') this.match = message;
    if (message.type === 'lobby_game_left') {
      this.room = null;
      this.match = null;
    }

    const pending = this.#pending.get(message.requestId);
    if (pending) {
      this.#pending.delete(message.requestId);
      clearTimeout(pending.timeout);
      if (message.type === 'error') pending.reject(new Error(message.code));
      else pending.resolve(message);
    }
    this.#emit(message.type, message);
  }

  connect() {
    this.#keepConnected = true;
    clearTimeout(this.#retry);
    if (this.#registration && this.#socket?.readyState === WebSocket.OPEN) return Promise.resolve(this.#registration);
    if (this.#connectPromise) return this.#connectPromise;
    if (this.#socket?.readyState === WebSocket.CLOSING) {
      return new Promise(resolve => this.#socket.addEventListener('close', resolve, { once: true }))
        .then(() => this.connect());
    }

    const socket = new WebSocket(this.url);
    this.#socket = socket;
    const promise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('connection_timeout'));
        socket.close();
      }, REQUEST_TIMEOUT_MS);
      socket.addEventListener('open', async () => {
        clearTimeout(timeout);
        try {
          const registration = await this.#send('register_user', { playerName: this.playerName, clientId: this.clientId });
          this.#retryDelay = 500;
          resolve(registration);
        } catch (error) {
          this.#keepConnected = false;
          socket.close();
          reject(error);
        }
      }, { once: true });
      socket.addEventListener('message', event => this.#receive(event));
      socket.addEventListener('close', event => {
        clearTimeout(timeout);
        const error = new Error(event.code === 4001 ? 'session_replaced' : 'connection_closed');
        if (event.code === 4001) this.#keepConnected = false;
        this.#socket = null;
        this.#registration = null;
        for (const pending of this.#pending.values()) {
          clearTimeout(pending.timeout);
          pending.reject(error);
        }
        this.#pending.clear();
        reject(error);
        if (this.#keepConnected) {
          this.#retry = setTimeout(() => this.connect().catch(() => {}), this.#retryDelay);
          this.#retryDelay = Math.min(this.#retryDelay * 2, 8000);
        }
        this.#emit('disconnected', { code: event.code });
      }, { once: true });
    });
    this.#connectPromise = promise.finally(() => { this.#connectPromise = null; });
    return this.#connectPromise;
  }

  disconnect() {
    this.#keepConnected = false;
    clearTimeout(this.#retry);
    this.#socket?.close();
  }

  #send(type, fields) {
    const socket = this.#socket;
    if (socket?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('connection_closed'));
    const requestId = String(++this.#requestNumber);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(new Error('request_timeout'));
      }, REQUEST_TIMEOUT_MS);
      this.#pending.set(requestId, { resolve, reject, timeout });
      try { socket.send(JSON.stringify({ ...fields, type, requestId })); } catch (error) {
        clearTimeout(timeout);
        this.#pending.delete(requestId);
        reject(error);
      }
    });
  }

  request(type, fields = {}) {
    if (!this.#registration) return Promise.reject(new Error('registration_required'));
    return this.#send(type, fields);
  }

  submitAction(choice) {
    if (!this.match) return Promise.reject(new Error('match_not_running'));
    return this.request('submit_action', { choice, revision: this.match.revision });
  }
}
