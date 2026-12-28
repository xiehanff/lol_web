import type {
  JoinedMessage,
  KillFeedEvent,
  LobbyUpdateMessage,
  SnapshotMessage,
  WelcomeMessage,
} from './protocol';

export type ServerMessage =
  | WelcomeMessage
  | LobbyUpdateMessage
  | JoinedMessage
  | SnapshotMessage
  | KillFeedEvent
  | { type: 'pong'; t: number };

export interface NetworkHandlers {
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onMessage: (msg: ServerMessage) => void;
  onPing: (ms: number) => void;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  public currentUrl = '';
  public connected = false;
  private handlers: NetworkHandlers;

  constructor(handlers: NetworkHandlers) {
    this.handlers = handlers;
  }

  static getDefaultUrl(): string {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = location.hostname || 'localhost';
    return `${proto}//${host}:3001`;
  }

  connect(url: string): void {
    this.disconnect();
    this.currentUrl = url;
    this.handlers.onStatus('connecting');
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.handlers.onStatus('connected');
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', t: Date.now() });
        }, 2000);
        this.send({ type: 'ping', t: Date.now() });
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'pong') {
            this.handlers.onPing(Math.max(1, Date.now() - msg.t));
            return;
          }
          this.handlers.onMessage(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.clearPing();
        this.handlers.onStatus('disconnected');
      };

      ws.onerror = () => {
        this.connected = false;
        this.clearPing();
        this.handlers.onStatus('disconnected');
      };
    } catch {
      this.handlers.onStatus('disconnected');
    }
  }

  private clearPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(data: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  disconnect(): void {
    this.clearPing();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
  }
}
