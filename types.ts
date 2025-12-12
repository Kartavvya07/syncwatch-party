export interface Participant {
  id: string;
  displayName: string;
  isLeader: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  color: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: number;
  isSystem?: boolean;
}

export enum RoomState {
  IDLE = 'IDLE',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  BUFFERING = 'BUFFERING'
}

export interface SyncState {
  timestamp: number; // The current video time
  playbackRate: number;
  status: RoomState;
  lastUpdate: number; // Server time when this state was broadcast
  videoUrl?: string; // URL of the video being played
}

export interface VideoMetadata {
  title: string;
  url: string;
  duration: number;
  poster: string;
}

export type EventType = 
  | 'player:action'
  | 'player:sync'
  | 'chat:message'
  | 'participant:join'
  | 'participant:leave'
  | 'participant:update'
  | 'room:state';

export interface RoomSettings {
  maxParticipants: number;
  isLocked: boolean;
}
