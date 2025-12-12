import { Participant, ChatMessage, RoomState, SyncState } from '../types';

// Service to handle communication between tabs using BroadcastChannel
class MockBackendService {
  private channel: BroadcastChannel | null = null;
  private listeners: Record<string, ((payload: any) => void)[]> = {};
  
  private myself: Participant | null = null;
  private participants: Participant[] = [];
  private syncState: SyncState = {
    timestamp: 0,
    playbackRate: 1,
    status: RoomState.PAUSED,
    lastUpdate: Date.now(),
    videoUrl: ''
  };

  private heartbeatInterval: any;
  private roomId: string | null = null;

  constructor() {}

  // --- Public API ---

  public async connect(roomId: string, displayName: string, initialVideoUrl?: string): Promise<{ user: Participant, currentSyncState: SyncState }> {
    this.roomId = roomId;
    this.channel = new BroadcastChannel(`syncwatch_room_${roomId}`);

    this.channel.onmessage = (event) => {
      this.handleMessage(event.data);
    };

    const id = Math.random().toString(36).substring(7);
    this.myself = {
      id,
      displayName,
      isLeader: false, // Assume follower until proven otherwise
      isMuted: false,
      isCameraOff: false,
      color: this.getRandomColor(),
    };

    // Broadcast JOIN request
    this.postMessage({ type: 'JOIN_REQUEST', payload: this.myself });

    // Wait a bit to see if there's a leader
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        // No leader responded, I become the leader
        if (this.myself) {
            this.myself.isLeader = true;
            this.participants = [this.myself];
            this.syncState.videoUrl = initialVideoUrl || '';
            this.emit('participant:update', this.participants);
            this.emit('room:state', { participants: this.participants, sync: this.syncState });
            resolve({ user: this.myself, currentSyncState: this.syncState });
            
            // Start heartbeat if I am leader
            this.startLeaderHeartbeat();
        }
      }, 300);

      // Listener for welcome packet (if room exists)
      const welcomeHandler = (payload: any) => {
        if (payload.targetId === id) {
          clearTimeout(timeout);
          this.participants = payload.participants;
          this.syncState = payload.syncState;
          
          // Ensure I am in the list
          if (!this.participants.find(p => p.id === this.myself?.id) && this.myself) {
              this.participants.push(this.myself);
          }
          
          this.emit('participant:update', this.participants);
          this.emit('room:state', { participants: this.participants, sync: this.syncState });
          
          if (this.myself) resolve({ user: this.myself, currentSyncState: this.syncState });
        }
      };
      
      this.on('internal:welcome', welcomeHandler);
    });
  }

  public disconnect() {
    if (this.myself) {
      this.postMessage({ type: 'LEAVE', payload: { id: this.myself.id } });
    }
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.channel?.close();
    this.channel = null;
    this.listeners = {};
    this.participants = [];
  }

  public sendMessage(content: string) {
    if (!this.myself) return;
    const message: ChatMessage = {
      id: Math.random().toString(36).substring(7),
      senderId: this.myself.id,
      senderName: this.myself.displayName,
      content,
      timestamp: Date.now(),
    };
    // Emit locally
    this.emit('chat:message', message);
    // Broadcast
    this.postMessage({ type: 'CHAT', payload: message });
  }

  public updatePlayerState(action: 'play' | 'pause' | 'seek', currentTime: number) {
    if (!this.myself?.isLeader) return;

    const newState: SyncState = {
      ...this.syncState,
      timestamp: currentTime,
      status: action === 'play' ? RoomState.PLAYING : RoomState.PAUSED,
      lastUpdate: Date.now(),
    };
    this.syncState = newState;

    this.postMessage({
      type: 'PLAYER_ACTION',
      payload: {
        type: action,
        currentTime,
        serverTimestamp: Date.now(),
        leaderId: this.myself.id
      }
    });
  }

  // --- Internal Logic ---

  private postMessage(data: { type: string; payload: any }) {
    this.channel?.postMessage(data);
  }

  private handleMessage(data: { type: string; payload: any }) {
    switch (data.type) {
      case 'JOIN_REQUEST':
        this.handleJoinRequest(data.payload);
        break;
      case 'WELCOME':
        this.emit('internal:welcome', data.payload);
        break;
      case 'ROOM_UPDATE':
         this.participants = data.payload.participants;
         this.emit('participant:update', this.participants);
         break;
      case 'PLAYER_ACTION':
        // Update local sync state
        this.syncState.status = data.payload.type === 'play' ? RoomState.PLAYING : RoomState.PAUSED;
        this.syncState.timestamp = data.payload.currentTime;
        this.syncState.lastUpdate = data.payload.serverTimestamp;
        this.emit('player:action', data.payload);
        break;
      case 'PLAYER_SYNC':
        this.syncState = data.payload;
        this.emit('player:sync', data.payload);
        break;
      case 'CHAT':
        this.emit('chat:message', data.payload);
        break;
      case 'LEAVE':
        this.participants = this.participants.filter(p => p.id !== data.payload.id);
        this.emit('participant:update', this.participants);
        // If leader left, simplistic election: oldest member becomes leader
        // (Not implemented fully for simplicity, assume leader stays)
        break;
    }
  }

  private handleJoinRequest(newUser: Participant) {
    if (this.myself?.isLeader) {
      // Add new user
      const exists = this.participants.find(p => p.id === newUser.id);
      if (!exists) {
        this.participants.push(newUser);
        this.emit('participant:update', this.participants);
        
        // Broadcast new list to everyone
        this.postMessage({
            type: 'ROOM_UPDATE',
            payload: { participants: this.participants }
        });
      }

      // Send Welcome specifically to the new user (others ignore due to targetId check)
      this.postMessage({
        type: 'WELCOME',
        payload: {
          targetId: newUser.id,
          participants: this.participants,
          syncState: this.syncState
        }
      });
    }
  }

  private startLeaderHeartbeat() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.heartbeatInterval = setInterval(() => {
        // As leader, I don't calculate my own time, I just send what I have.
        // However, this method is called from the service, which doesn't know the exact video element time 
        // unless updated.
        // We will rely on `updateLeaderTime` being called from the UI or just trust the last known + elapsed.
        
        if (this.syncState.status === RoomState.PLAYING) {
           const now = Date.now();
           const delta = (now - this.syncState.lastUpdate) / 1000;
           this.syncState.timestamp += delta;
           this.syncState.lastUpdate = now;
        }

        this.postMessage({
            type: 'PLAYER_SYNC',
            payload: this.syncState
        });
    }, 2000);
  }
  
  // Call this from UI to keep service source of truth accurate
  public reportLeaderTime(time: number) {
      if(this.myself?.isLeader) {
          this.syncState.timestamp = time;
          this.syncState.lastUpdate = Date.now();
      }
  }

  public on(event: string, callback: (payload: any) => void) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
    return () => {
      this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
    };
  }

  private emit(event: string, payload: any) {
    if (this.listeners[event]) this.listeners[event].forEach(cb => cb(payload));
  }

  private getRandomColor() {
    const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  public async uploadFile(file: File, onProgress: (percent: number) => void): Promise<string> {
    return new Promise((resolve) => {
      let progress = 0;
      const interval = setInterval(() => {
        progress += 10;
        onProgress(progress);
        if (progress >= 100) {
          clearInterval(interval);
          resolve(URL.createObjectURL(file));
        }
      }, 50);
    });
  }
}

export const mockBackend = new MockBackendService();
