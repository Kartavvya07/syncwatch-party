import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, Maximize, MessageSquare, Share2, LogOut, SkipForward, SkipBack, Copy, Check, VideoOff } from 'lucide-react';
import { DraggablePeer } from '../components/DraggablePeer';
import { mockBackend } from '../services/mockService';
import { Participant, ChatMessage, RoomState, SyncState } from '../types';

interface RoomProps {
  roomId: string;
  initialDisplayName: string;
  initialVideoUrl?: string; // Optional: only if uploaded locally
  onLeave: () => void;
}

const DEFAULT_VIDEO = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";

export const Room: React.FC<RoomProps> = ({ roomId, initialDisplayName, initialVideoUrl, onLeave }) => {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [myself, setMyself] = useState<Participant | null>(null);
  const [syncState, setSyncState] = useState<SyncState>({
    timestamp: 0,
    playbackRate: 1,
    status: RoomState.PAUSED,
    lastUpdate: 0,
    videoUrl: ''
  });

  const [chatOpen, setChatOpen] = useState(true);
  const [newMessage, setNewMessage] = useState('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [showControls, setShowControls] = useState(true);
  const [copied, setCopied] = useState(false);
  const [videoSrc, setVideoSrc] = useState<string>("");
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<any>(null);

  // Initialize Connection
  useEffect(() => {
    const init = async () => {
      // 1. Get Local Media
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          setLocalStream(stream);
          setMediaError(null);
        } else {
           console.warn("Media devices API not supported.");
           setMediaError("Camera not supported");
        }
      } catch (err: any) {
        console.warn("Failed to get local media:", err);
        setMediaError("Camera permission denied");
      }

      // 2. Connect to Backend
      const { user, currentSyncState } = await mockBackend.connect(roomId, initialDisplayName, initialVideoUrl);
      setMyself(user);
      
      // Determine what video to play
      let source = DEFAULT_VIDEO;
      
      if (initialVideoUrl) {
          source = initialVideoUrl;
      } else if (currentSyncState.videoUrl) {
          if (currentSyncState.videoUrl.startsWith('blob:')) {
              console.warn("Host is using a local file. Falling back to default.");
          } else {
              source = currentSyncState.videoUrl;
          }
      }
      setVideoSrc(source);
    };

    init();

    // 3. Listeners
    const unsubAction = mockBackend.on('player:action', (payload: any) => {
      // Leader sent an action
      if (mockBackend['myself']?.isLeader) return;

      const adjustedTime = payload.currentTime;
      
      if (videoRef.current) {
        const drift = Math.abs(videoRef.current.currentTime - adjustedTime);
        if (drift > 0.5) {
          videoRef.current.currentTime = adjustedTime;
        }
        if (payload.type === 'play') videoRef.current.play().catch(() => {});
        else if (payload.type === 'pause') videoRef.current.pause();
      }
      
      setSyncState(prev => ({
        ...prev,
        status: payload.type === 'play' ? RoomState.PLAYING : RoomState.PAUSED,
        timestamp: payload.currentTime,
        lastUpdate: Date.now()
      }));
    });

    const unsubSync = mockBackend.on('player:sync', (state: SyncState) => {
      if (mockBackend['myself']?.isLeader) return;

      if (videoRef.current && state.status === RoomState.PLAYING) {
        const drift = videoRef.current.currentTime - state.timestamp;
        if (Math.abs(drift) > 1.0) {
           videoRef.current.currentTime = state.timestamp;
        } 
      }
    });

    const unsubChat = mockBackend.on('chat:message', (msg: ChatMessage) => {
      setMessages(prev => [...prev, msg]);
    });

    const unsubParts = mockBackend.on('participant:update', (parts: Participant[]) => {
      setParticipants(parts);
    });

    return () => {
      unsubAction();
      unsubSync();
      unsubChat();
      unsubParts();
      localStream?.getTracks().forEach(track => track.stop());
      mockBackend.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync leader time report
  useEffect(() => {
    if (!myself?.isLeader) return;
    const interval = setInterval(() => {
        if(videoRef.current) {
            mockBackend.reportLeaderTime(videoRef.current.currentTime);
        }
    }, 1000);
    return () => clearInterval(interval);
  }, [myself?.isLeader]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handlePlay = () => {
    if (myself?.isLeader) {
      mockBackend.updatePlayerState('play', videoRef.current?.currentTime || 0);
    } else {
      // Optimistic revert for non-leaders
      if (videoRef.current) videoRef.current.pause(); 
    }
  };

  const handlePause = () => {
    if (myself?.isLeader) {
      mockBackend.updatePlayerState('pause', videoRef.current?.currentTime || 0);
    } else {
       if (videoRef.current) videoRef.current.play().catch(() => {});
    }
  };

  const togglePlay = () => {
    // Only leader can toggle via click, or we can allow local pause (but sync will override)
    // For this app, we strictly enforce leader control for actions
    if (syncState.status === RoomState.PLAYING) {
      handlePause();
    } else {
      handlePlay();
    }
  };

  const handleSeek = (time: number) => {
    if (myself?.isLeader) {
      mockBackend.updatePlayerState('seek', time);
      if (videoRef.current) videoRef.current.currentTime = time;
    }
  };

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    mockBackend.sendMessage(newMessage);
    setNewMessage('');
  };

  // Controls Visibility Logic
  const showControlsOverlay = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
  };

  const keepControlsVisible = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
  };

  const copyInviteLink = () => {
    // Use the current URL path without query params + new room param
    const baseUrl = window.location.href.split('?')[0];
    const url = `${baseUrl}?room=${roomId}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="h-screen w-screen bg-black flex overflow-hidden relative" onMouseMove={showControlsOverlay}>
      
      {/* --- Peer Floating Cards --- */}
      <div className="absolute top-4 left-4 z-40 flex flex-col gap-4 pointer-events-none"> 
         <div className="pointer-events-auto">
            {myself && (
                <DraggablePeer 
                    name={myself.displayName} 
                    isSelf 
                    stream={localStream} 
                    initialX={16} 
                    initialY={16} 
                    color={myself.color}
                />
            )}
            {/* Show error notification if media failed */}
            {mediaError && (
              <div className="bg-red-500/20 backdrop-blur-md border border-red-500/50 text-red-200 p-3 rounded-lg text-xs max-w-[160px] flex items-center gap-2">
                <VideoOff size={16} />
                <span>{mediaError}. Check permissions.</span>
              </div>
            )}

            {participants.filter(p => p.id !== myself?.id).map((p, idx) => (
                <DraggablePeer
                    key={p.id}
                    name={p.displayName}
                    initialX={16}
                    initialY={140 + (idx * 120)}
                    color={p.color}
                />
            ))}
         </div>
      </div>

      {/* --- Main Player Area --- */}
      <div className={`flex-1 relative flex flex-col transition-all duration-300 ${chatOpen ? 'mr-80' : 'mr-0'}`}>
        
        {/* Top Bar */}
        <div className={`absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-black/80 to-transparent z-30 flex items-center justify-between px-6 transition-opacity duration-300 ${showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
            <div className="flex items-center gap-3 ml-44"> 
                <h1 className="text-white font-bold text-lg drop-shadow-md">
                    {initialVideoUrl ? 'Local Upload' : 'Watch Party'}
                </h1>
                <span className="px-2 py-0.5 bg-red-500/80 text-white text-xs font-bold rounded uppercase tracking-wider">
                    {syncState.status === RoomState.PLAYING ? 'Playing' : 'Paused'}
                </span>
            </div>
            <div className="flex items-center gap-3">
                <button 
                    onClick={copyInviteLink}
                    className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors text-sm font-medium backdrop-blur-md"
                >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? 'Copied!' : 'Invite Friends'}
                </button>
                <button onClick={onLeave} className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-full transition-colors" title="Leave Room">
                    <LogOut size={20} />
                </button>
            </div>
        </div>

        {/* Video Element */}
        <div className="flex-1 bg-black flex items-center justify-center relative group">
            <video
                ref={videoRef}
                src={videoSrc}
                className="w-full h-full max-h-screen object-contain cursor-pointer"
                onClick={togglePlay}
                onPlay={handlePlay}
                onPause={handlePause}
                playsInline
            />
            
            {/* Centered Play/Pause Animation or Icon could go here */}
            {syncState.status === RoomState.PAUSED && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="bg-black/40 p-4 rounded-full backdrop-blur-sm">
                        <Play size={48} fill="white" className="text-white ml-1" />
                    </div>
                </div>
            )}
            
            {!initialVideoUrl && syncState.videoUrl?.startsWith('blob:') && (
                <div className="absolute top-20 right-4 bg-orange-500/20 border border-orange-500/50 text-orange-200 px-4 py-2 rounded text-sm max-w-sm pointer-events-none z-20">
                    Host is playing a local file. We are syncing timing with the default demo video.
                </div>
            )}

            {!myself && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-50">
                    <div className="text-center space-y-2">
                        <div className="w-10 h-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                        <p className="text-white font-medium">Joining room...</p>
                    </div>
                </div>
            )}
        </div>

        {/* Bottom Controls */}
        <div 
            className={`absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-black/90 via-black/50 to-transparent z-30 px-6 pb-6 flex flex-col justify-end transition-opacity duration-300 ${showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
            onMouseEnter={keepControlsVisible}
            onMouseLeave={showControlsOverlay}
        >
            <div className="w-full h-1.5 bg-white/20 rounded-full mb-4 cursor-pointer relative group" 
                 onClick={(e) => {
                     const rect = e.currentTarget.getBoundingClientRect();
                     const percent = (e.clientX - rect.left) / rect.width;
                     if(videoRef.current) handleSeek(percent * videoRef.current.duration);
                 }}>
                <div className="absolute top-0 left-0 bottom-0 bg-brand-500 rounded-full" style={{ width: `${(syncState.timestamp / (videoRef.current?.duration || 1)) * 100}%` }}></div>
                <div className="absolute top-1/2 -mt-1.5 -ml-1.5 w-3 h-3 bg-white rounded-full shadow scale-0 group-hover:scale-100 transition-transform" style={{ left: `${(syncState.timestamp / (videoRef.current?.duration || 1)) * 100}%` }}></div>
            </div>

            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <button 
                        onClick={() => syncState.status === RoomState.PLAYING ? handlePause() : handlePlay()}
                        className="w-10 h-10 bg-white text-black rounded-full flex items-center justify-center hover:scale-105 transition-transform"
                    >
                        {syncState.status === RoomState.PLAYING ? <Pause size={20} fill="black" /> : <Play size={20} fill="black" className="ml-0.5" />}
                    </button>
                    
                    <button onClick={() => videoRef.current && (videoRef.current.currentTime -= 10)} className="text-white/80 hover:text-white transition-colors">
                        <SkipBack size={20} />
                    </button>
                    <button onClick={() => videoRef.current && (videoRef.current.currentTime += 10)} className="text-white/80 hover:text-white transition-colors">
                        <SkipForward size={20} />
                    </button>

                    <div className="group relative flex items-center gap-2 ml-2">
                        <Volume2 size={20} className="text-white/80" />
                        <div className="w-0 overflow-hidden group-hover:w-20 transition-all duration-300">
                             <input type="range" min="0" max="1" step="0.1" className="w-20 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-brand-500" onChange={(e) => { if(videoRef.current) videoRef.current.volume = parseFloat(e.target.value) }} />
                        </div>
                    </div>
                    
                    <span className="text-xs font-mono text-white/70 ml-2">
                        {formatTime(syncState.timestamp)} / {formatTime(videoRef.current?.duration || 0)}
                    </span>
                </div>

                <div className="flex items-center gap-3">
                    {!myself?.isLeader && (
                         <span className="text-xs text-brand-400 border border-brand-400/30 px-2 py-1 rounded bg-brand-500/10">
                            Syncing to {participants.find(p => p.isLeader)?.displayName}
                         </span>
                    )}
                    <button 
                        onClick={() => setChatOpen(!chatOpen)}
                        className={`p-2 rounded-full transition-colors ${chatOpen ? 'bg-white/20 text-white' : 'text-white/70 hover:bg-white/10'}`}
                    >
                        <MessageSquare size={20} />
                    </button>
                    <button onClick={() => { if(videoRef.current) videoRef.current.requestFullscreen() }} className="p-2 text-white/70 hover:bg-white/10 rounded-full transition-colors">
                        <Maximize size={20} />
                    </button>
                </div>
            </div>
        </div>
      </div>

      {/* --- Chat Panel --- */}
      <div className={`fixed right-0 top-0 bottom-0 w-80 bg-slate-900 border-l border-slate-700 shadow-2xl flex flex-col transition-transform duration-300 z-50 ${chatOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800 bg-slate-900">
            <h3 className="font-semibold text-white">Chat ({participants.length})</h3>
            <button onClick={() => setChatOpen(false)} className="text-slate-400 hover:text-white">
                <SkipForward size={16} className="rotate-180" />
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
            {messages.map((msg) => (
                <div key={msg.id} className={`flex flex-col ${msg.senderId === myself?.id ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-baseline gap-2 mb-1">
                        <span className={`text-xs font-bold ${msg.senderId === myself?.id ? 'text-brand-400' : 'text-slate-300'}`}>
                            {msg.senderName}
                        </span>
                        <span className="text-[10px] text-slate-600">
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    </div>
                    <div className={`px-3 py-2 rounded-lg text-sm max-w-[85%] break-words ${
                        msg.senderId === myself?.id 
                        ? 'bg-brand-600 text-white rounded-tr-none' 
                        : 'bg-slate-800 text-slate-200 rounded-tl-none border border-slate-700'
                    }`}>
                        {msg.content}
                    </div>
                </div>
            ))}
            <div ref={chatEndRef} />
        </div>

        <form onSubmit={sendMessage} className="p-4 bg-slate-900 border-t border-slate-800">
            <div className="relative">
                <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Type a message..."
                    className="w-full bg-slate-800 text-white text-sm rounded-full pl-4 pr-10 py-2.5 border border-slate-700 focus:outline-none focus:border-brand-500"
                />
                <button 
                    type="submit" 
                    disabled={!newMessage.trim()}
                    className="absolute right-1.5 top-1.5 p-1.5 bg-brand-600 text-white rounded-full hover:bg-brand-500 disabled:opacity-50"
                >
                    <Play size={14} fill="white" className="ml-0.5" />
                </button>
            </div>
        </form>
      </div>
    </div>
  );
};
