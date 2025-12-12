import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, Video, VideoOff } from 'lucide-react';

interface DraggablePeerProps {
  name: string;
  isSelf?: boolean;
  stream?: MediaStream | null;
  initialX: number;
  initialY: number;
  color: string;
}

export const DraggablePeer: React.FC<DraggablePeerProps> = ({ 
  name, 
  isSelf, 
  stream, 
  initialX, 
  initialY,
  color 
}) => {
  const [position, setPosition] = useState({ x: initialX, y: initialY });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const videoRef = useRef<HTMLVideoElement>(null);
  
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  // Manage Stream Tracks
  useEffect(() => {
    if (stream) {
      stream.getAudioTracks().forEach(track => track.enabled = micOn);
      stream.getVideoTracks().forEach(track => track.enabled = camOn);
    }
  }, [micOn, camOn, stream]);

  // Attach Video Source
  useEffect(() => {
    if (videoRef.current && stream && camOn) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, camOn]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y
    });
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDragging) {
      setPosition({
        x: e.clientX - dragOffset.x,
        y: e.clientY - dragOffset.y
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    (e.target as Element).releasePointerCapture(e.pointerId);
  };

  return (
    <div
      className="absolute w-40 h-28 bg-slate-800 rounded-lg shadow-xl overflow-hidden border border-slate-700 cursor-move z-50 group hover:ring-2 hover:ring-brand-500 transition-shadow"
      style={{ 
        left: position.x, 
        top: position.y,
        touchAction: 'none'
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <div className="relative w-full h-full bg-black flex items-center justify-center">
        {stream && camOn ? (
           <video 
             ref={videoRef} 
             autoPlay 
             muted // Always mute peers in this simplified view, especially self
             playsInline 
             className="w-full h-full object-cover transform -scale-x-100" // Mirror effect
           />
        ) : (
          <div className="w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold text-white" style={{ backgroundColor: color }}>
            {name.charAt(0).toUpperCase()}
          </div>
        )}
        
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2 flex items-center justify-between">
          <span className="text-xs font-medium text-white truncate max-w-[80px]">{name} {isSelf && '(You)'}</span>
          <div className="flex gap-1">
             {micOn ? <Mic size={12} className="text-green-400" /> : <MicOff size={12} className="text-red-400" />}
          </div>
        </div>

        {isSelf && (
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
            <button 
              onClick={(e) => { e.stopPropagation(); setMicOn(!micOn); }}
              className={`p-1.5 rounded-full ${micOn ? 'bg-slate-600 hover:bg-slate-500' : 'bg-red-500 hover:bg-red-400'}`}
            >
              {micOn ? <Mic size={14} /> : <MicOff size={14} />}
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); setCamOn(!camOn); }}
              className={`p-1.5 rounded-full ${camOn ? 'bg-slate-600 hover:bg-slate-500' : 'bg-red-500 hover:bg-red-400'}`}
            >
              {camOn ? <Video size={14} /> : <VideoOff size={14} />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
