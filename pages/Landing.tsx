import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileVideo, Users, PlayCircle, Link as LinkIcon } from 'lucide-react';
import { mockBackend } from '../services/mockService';

interface LandingProps {
  onJoinRoom: (roomId: string, displayName: string, videoUrl?: string) => void;
}

export const Landing: React.FC<LandingProps> = ({ onJoinRoom }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [inviteRoomId, setInviteRoomId] = useState<string | null>(null);
  
  const inputRef = useRef<HTMLInputElement>(null);

  // Check for invite link on mount
  useEffect(() => {
    // Explicitly read from window to ensure we catch it
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setInviteRoomId(roomParam);
    }
  }, []);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file: File) => {
    if (file.type.startsWith('video/')) {
      setFile(file);
    } else {
      alert("Please upload a video file.");
    }
  };

  const startUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    const url = await mockBackend.uploadFile(file, setProgress);
    setIsUploading(false);
    setUploadedVideoUrl(url);
  };

  const handleEnterRoom = () => {
    if (!displayName.trim()) return;
    const roomId = inviteRoomId || 'room-' + Math.random().toString(36).substring(2, 9);
    onJoinRoom(roomId, displayName, uploadedVideoUrl || undefined);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-gradient-to-br from-slate-900 to-slate-800">
      <div className="w-full max-w-lg space-y-8">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-4">
             <div className="bg-brand-500/10 p-4 rounded-full">
                <Users size={48} className="text-brand-500" />
             </div>
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight text-white">SyncWatch</h1>
          <p className="text-slate-400 text-lg">
            {inviteRoomId ? 'You are invited to a watch party!' : 'Watch videos in perfect sync with friends.'}
          </p>
        </div>

        {/* If invited, skip upload */}
        {inviteRoomId ? (
           <div className="bg-slate-800/50 backdrop-blur-sm p-8 rounded-2xl border border-slate-700 shadow-2xl space-y-6">
             <div className="flex items-center gap-2 text-brand-400 bg-brand-400/10 p-3 rounded-lg justify-center">
                <LinkIcon size={16} />
                <span className="text-sm font-medium">Joining Room: {inviteRoomId}</span>
             </div>
             
             <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Your Name</label>
                <input 
                  type="text" 
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-brand-500 outline-none"
                  onKeyDown={(e) => e.key === 'Enter' && handleEnterRoom()}
                  autoFocus
                />
             </div>
             <button 
                onClick={handleEnterRoom}
                disabled={!displayName.trim()}
                className="w-full py-3 bg-brand-600 hover:bg-brand-500 disabled:opacity-50 text-white rounded-lg font-bold text-lg transition-all"
              >
                Join Party
              </button>
           </div>
        ) : (
          /* Normal Flow */
          !uploadedVideoUrl ? (
            <div className="bg-slate-800/50 backdrop-blur-sm p-8 rounded-2xl border border-slate-700 shadow-2xl space-y-6">
              <h2 className="text-xl font-semibold text-white">1. Upload a Video</h2>
              
              <div 
                className={`relative h-64 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer
                  ${dragActive ? 'border-brand-500 bg-brand-500/10' : 'border-slate-600 hover:border-slate-500 hover:bg-slate-700/30'}
                  ${file ? 'bg-slate-700/50 border-solid border-slate-500' : ''}
                `}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
              >
                <input 
                  ref={inputRef}
                  type="file" 
                  className="hidden" 
                  accept="video/*" 
                  onChange={handleFileChange} 
                />
                
                {isUploading ? (
                  <div className="w-full px-10 space-y-4">
                    <div className="flex justify-between text-sm text-slate-300">
                      <span>Uploading...</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-brand-500 transition-all duration-300 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                ) : file ? (
                  <div className="text-center space-y-2">
                    <FileVideo size={48} className="mx-auto text-brand-400" />
                    <p className="text-white font-medium truncate max-w-[200px]">{file.name}</p>
                    <p className="text-slate-400 text-sm">{(file.size / (1024*1024)).toFixed(2)} MB</p>
                    <button 
                      onClick={(e) => { e.stopPropagation(); startUpload(); }}
                      className="mt-4 px-6 py-2 bg-brand-600 hover:bg-brand-500 text-white rounded-full font-medium transition-colors"
                    >
                      Process & Start
                    </button>
                  </div>
                ) : (
                  <div className="text-center space-y-2 pointer-events-none">
                    <Upload size={48} className="mx-auto text-slate-500" />
                    <p className="text-slate-300 font-medium">Drag & drop video file</p>
                  </div>
                )}
              </div>
              
              <div className="flex items-center gap-4">
                 <div className="h-px bg-slate-700 flex-1"></div>
                 <span className="text-slate-500 text-sm">OR</span>
                 <div className="h-px bg-slate-700 flex-1"></div>
              </div>

              <button 
                onClick={() => onJoinRoom('demo-public', 'Guest')}
                className="w-full py-3 text-slate-300 hover:text-white hover:bg-slate-700/50 rounded-lg transition-colors text-sm"
              >
                Start with Demo Video
              </button>
            </div>
          ) : (
            <div className="bg-slate-800/50 backdrop-blur-sm p-8 rounded-2xl border border-slate-700 shadow-2xl space-y-6">
              <h2 className="text-xl font-semibold text-white">2. Create Your Room</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-1">Display Name</label>
                  <input 
                    type="text" 
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-brand-500 outline-none"
                    onKeyDown={(e) => e.key === 'Enter' && handleEnterRoom()}
                    autoFocus
                  />
                </div>
                
                <button 
                  onClick={handleEnterRoom}
                  disabled={!displayName.trim()}
                  className="w-full py-3 bg-brand-600 hover:bg-brand-500 disabled:opacity-50 text-white rounded-lg font-bold text-lg shadow-lg hover:shadow-brand-500/20 transition-all flex items-center justify-center gap-2"
                >
                  <PlayCircle size={20} />
                  Enter Room
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
};
