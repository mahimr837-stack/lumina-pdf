import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  Send,
  Users,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  buildRoomInviteSvg,
  clearCachedRoomMessages,
  generateRoomCode,
  getCachedRoomMessages,
  RoomChannel,
  type RoomConnectionStatus,
  type RoomMessage,
  type RoomPeer,
} from '../../services/roomSync';
import { createId } from '../../utils/id';

export const RoomsView: React.FC = () => {
  const {
    activeRoomCode,
    activeRoomRole,
    setActiveRoomCode,
    currentPage,
    activeDocId,
    setView,
    pushToast,
  } = useWorkspaceStore();

  const [joinInput, setJoinInput] = useState('');
  const [wsUrl, setWsUrl] = useState('');
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [connStatus, setConnStatus] = useState<RoomConnectionStatus>('connecting');
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const channelRef = useRef<RoomChannel | null>(null);

  useEffect(() => {
    if (!activeRoomCode) {
      channelRef.current?.close();
      channelRef.current = null;
      setPeers([]);
      setMessages([]);
      setConnStatus('connecting');
      return;
    }

    const ch = new RoomChannel(activeRoomCode, currentPage, activeRoomRole, wsUrl || undefined);
    channelRef.current = ch;
    setPeers([ch.me]);
    setMessages(getCachedRoomMessages(activeRoomCode));
    const unsubStatus = ch.onStatus(setConnStatus);

    const unsub = ch.onEvent((ev) => {
      if (ev.type === 'join' || ev.type === 'heartbeat') {
        setPeers((prev) => {
          const rest = prev.filter((p) => p.id !== ev.peer.id);
          return [...rest, { ...ev.peer, lastSeen: Date.now() }];
        });
        if (ev.type === 'join' && ev.peer.id !== ch.me.id) {
          ch.broadcast({ type: 'heartbeat', peer: ch.me });
        }
      } else if (ev.type === 'leave') {
        setPeers((prev) => prev.filter((p) => p.id !== ev.peerId));
      } else if (ev.type === 'chat') {
        setMessages((prev) =>
          prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]
        );
      }
    });

    return () => {
      unsubStatus();
      unsub();
      ch.close();
      channelRef.current = null;
    };
  }, [activeRoomCode, activeRoomRole]);

  const inviteSvg = useMemo(
    () => (activeRoomCode ? buildRoomInviteSvg(activeRoomCode) : ''),
    [activeRoomCode]
  );

  const handleCreate = () => {
    const code = generateRoomCode();
    setActiveRoomCode(code, 'host');
    pushToast(`Created P2P study room ${code}`, 'success');
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) {
      pushToast('Enter a valid 6-character room code.', 'warning');
      return;
    }
    setActiveRoomCode(code, 'guest');
    setJoinInput('');
    pushToast(`Joining study room ${code}...`, 'success');
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !channelRef.current) return;
    const msg: RoomMessage = {
      id: createId('rmsg'),
      sender: channelRef.current.me.name,
      senderId: channelRef.current.me.id,
      text,
      page: currentPage,
      createdAt: Date.now(),
    };
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    channelRef.current.broadcast({ type: 'chat', message: msg });
    setChatInput('');
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6" style={{ color: 'var(--accent)' }} />
            Study Rooms
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
            Zero-backend peer-to-peer rooms using <strong>WebRTC (PeerJS)</strong> across phones and laptops + instant <strong>BroadcastChannel</strong> across local tabs.
          </p>
        </div>

        {!activeRoomCode ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className="rounded-2xl border p-6 space-y-4"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <h2 className="font-semibold text-lg">Create a Room</h2>
              <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                Generates a unique 6-character code and invite QR matrix. Open a second browser tab to test live cursor & highlight sync!
              </p>
              <input
                type="text"
                placeholder="Optional WebSocket URL (wss://...)"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
              />
              <button
                type="button"
                onClick={handleCreate}
                className="w-full py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Create Study Room
              </button>
            </div>

            <form
              onSubmit={handleJoin}
              className="rounded-2xl border p-6 space-y-4"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <h2 className="font-semibold text-lg">Join with Code</h2>
              <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                Enter the 6-character code shared by your study partner.
              </p>
              <input
                type="text"
                maxLength={6}
                placeholder="e.g. AB12CD"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                className="w-full h-11 px-4 rounded-xl border text-center font-mono text-lg tracking-widest uppercase outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl text-sm font-semibold border cursor-pointer"
                style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
              >
                Join Room
              </button>
            </form>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Invite card */}
            <div
              className="rounded-2xl border p-5 space-y-4 text-center"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                Room Code
              </div>
              <div className="text-3xl font-mono font-bold tracking-widest" style={{ color: 'var(--accent)' }}>
                {activeRoomCode}
              </div>
              <div className="flex justify-center">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                  style={{
                    backgroundColor:
                      connStatus === 'p2p-live'
                        ? 'rgba(15, 118, 110, 0.14)'
                        : 'var(--bg-muted)',
                    color:
                      connStatus === 'p2p-live' ? 'var(--success)' : 'var(--fg-muted)',
                  }}
                >
                  {connStatus === 'p2p-live'
                    ? `WebRTC P2P Live (${activeRoomRole})`
                    : connStatus === 'connecting'
                    ? 'Connecting P2P...'
                    : 'Local tabs only (BroadcastChannel)'}
                </span>
              </div>
              <div
                className="mx-auto w-fit rounded-xl border p-2 bg-white"
                style={{ borderColor: 'var(--border)' }}
                dangerouslySetInnerHTML={{ __html: inviteSvg }}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeRoomCode);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="flex-1 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearCachedRoomMessages(activeRoomCode);
                    setActiveRoomCode(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium border inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
                >
                  <LogOut className="w-3.5 h-3.5" /> Leave
                </button>
              </div>
              {activeDocId && (
                <button
                  type="button"
                  onClick={() => setView('reader')}
                  className="w-full py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  Return to PDF Reader
                </button>
              )}
              <div className="text-left pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                  Active Peers ({peers.length})
                </div>
                {peers.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span>{p.name}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Room chat */}
            <div
              className="md:col-span-2 rounded-2xl border flex flex-col h-[460px] overflow-hidden"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div className="px-4 py-3 border-b font-semibold text-sm" style={{ borderColor: 'var(--border)' }}>
                Live Study Chat
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {messages.length === 0 ? (
                  <p className="text-xs text-center py-12" style={{ color: 'var(--fg-muted)' }}>
                    No messages yet. Say hi to your study group!
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl p-2.5 text-xs border"
                      style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center justify-between text-[10px] mb-1" style={{ color: 'var(--fg-muted)' }}>
                        <span className="font-semibold">{m.sender}</span>
                        <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <div>{m.text}</div>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleSend} className="p-3 border-t flex gap-2" style={{ borderColor: 'var(--border)' }}>
                <input
                  type="text"
                  placeholder="Write a message to the room..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <Send className="w-3.5 h-3.5" /> Send
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
