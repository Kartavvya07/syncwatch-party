import React, { useState } from 'react';
import { Landing } from './pages/Landing';
import { Room } from './pages/Room';

export default function App() {
  const [currentRoom, setCurrentRoom] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string | undefined>(undefined);

  const handleJoinRoom = (roomId: string, name: string, url?: string) => {
    setCurrentRoom(roomId);
    setDisplayName(name);
    setVideoUrl(url);
    
    // Update URL without reload to support refreshing
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set('room', roomId);
    window.history.pushState({}, '', newUrl);
  };

  const handleLeaveRoom = () => {
    setCurrentRoom(null);
    setDisplayName('');
    setVideoUrl(undefined);
    
    // Clear URL param
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete('room');
    window.history.pushState({}, '', newUrl);
  };

  if (currentRoom) {
    return (
      <Room 
        roomId={currentRoom} 
        initialDisplayName={displayName} 
        initialVideoUrl={videoUrl}
        onLeave={handleLeaveRoom} 
      />
    );
  }

  return <Landing onJoinRoom={handleJoinRoom} />;
}
