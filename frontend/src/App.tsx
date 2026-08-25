import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import ArtifactViewer from './components/ArtifactViewer';
import "./index.css";

// CONFIGURATIONS & API BASE

const API_BASE = "http://localhost:8000";

export default function App() {
  // Application State
  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState('ollama');
  const [activeArtifact, setActiveArtifact] = useState(null);

  // Resizable Panel State (Range: 20% - 80%)
  const [artifactWidthPercent, setArtifactWidthPercent] = useState(45);
  const [isResizing, setIsResizing] = useState(false);

  const messagesEndRef = useRef(null);

  // LIFECYCLE HOOKS & SCROLLING
  useEffect(() => {
    fetchSessions();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);


  // DRAGGABLE RESIZER HANDLERS
  const handleMouseDown = useCallback(() => {
    setIsResizing(true);
  }, []);

  const handleMouseMove = useCallback((e) => {
    if (!isResizing) return;
    const windowWidth = window.innerWidth;
    const calculatedPercent = ((windowWidth - e.clientX) / windowWidth) * 100;

    if (calculatedPercent >= 20 && calculatedPercent <= 80) {
      setArtifactWidthPercent(calculatedPercent);
    }
  }, [isResizing]);

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
  }, []);

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    } else {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);



  // SESSION & MESSAGE HANDLERS

  const fetchSessions = async () => {
    try {
      const response = await axios.get(`${API_BASE}/sessions`);
      setSessions(response.data);
      if (response.data.length > 0 && !currentSessionId) {
        selectSession(response.data[0].id);
      }
    } catch (err) {
      console.error("Failed to load sessions:", err);
    }
  };

  const selectSession = async (id) => {
    setCurrentSessionId(id);
    try {
      const response = await axios.get(`${API_BASE}/sessions/${id}/messages`);
      setMessages(response.data);

      // Auto load last artifact if exists
      for (let i = response.data.length - 1; i >= 0; i--) {
        if (response.data[i].role === 'assistant') {
          const found = extractArtifact(response.data[i].content);
          if (found) {
            setActiveArtifact(found);
            break;
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch session messages:", err);
    }
  };

  const createNewSession = async () => {
    try {
      const response = await axios.post(`${API_BASE}/sessions`, { title: "New Conversation" });
      setSessions([response.data, ...sessions]);
      setCurrentSessionId(response.data.session_id);
      setMessages([]);
      setActiveArtifact(null);
    } catch (err) {
      console.error("Failed to create new session:", err);
    }
  };


  
  // ARTIFACT PARSERS & TEXT SANITIZERS
  const extractArtifact = (text) => {
    if (!text) return null;

    // Pattern 1: Strict :::artifact tag
    const artifactRegex = /:::artifact\s*(?:type="([^"]*)")?\s*(?:title="([^"]*)")?\s*([\s\S]*?)(:::|$)/i;
    const match = text.match(artifactRegex);
    if (match && match[3] && match[3].trim().length > 10) {
      return {
        type: match[1] || "html",
        title: match[2] || "Interactive Component",
        content: match[3].replace(/:::$/, '').trim()
      };
    }

    // Pattern 2: Standard HTML/XML codeblock fallback
    const codeBlockRegex = /```(?:html|xml)?\s*([\s\S]*?)```/i;
    const codeMatch = text.match(codeBlockRegex);
    if (codeMatch && codeMatch[1]) {
      const rawCode = codeMatch[1].trim();
      if (rawCode.includes('<div') || rawCode.includes('<button') || rawCode.includes('<html') || rawCode.includes('<script')) {
        return {
          type: "html",
          title: "HTML Component",
          content: rawCode
        };
      }
    }

    // Pattern 3: Raw HTML tags without backticks
    if (text.includes('<div') && text.includes('</div>')) {
      const startIndex = text.indexOf('<div');
      const endIndex = text.lastIndexOf('</div>') + 6;
      if (endIndex > startIndex) {
        return {
          type: "html",
          title: "UI Component",
          content: text.substring(startIndex, endIndex).trim()
        };
      }
    }

    return null;
  };

  const getCleanText = (text) => {
    if (!text) return '';
    return text
      .replace(/:::artifact[\s\S]*?(:::|$)/g, '')
      .replace(/```(?:html|xml)?[\s\S]*?```/g, '')
      .trim();
  };


 
  // REAL-TIME STREAMING CHAT DISPATCHER
  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userText = input;
    const userMessage = { role: 'user', content: userText };
    setInput('');
    setLoading(true);

    setMessages(prev => [...prev, userMessage, { role: 'assistant', content: '', sources: [] }]);

    try {
      const response = await fetch(`${API_BASE}/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: currentSessionId,
          message: userText,
          provider: provider,
          model: provider === 'ollama' ? 'llama3.2' : 'claude-3-5-sonnet-20241022'
        })
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let streamedBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const rawChunk = decoder.decode(value);
        const eventLines = rawChunk.split('\n');

        for (const line of eventLines) {
          if (line.startsWith('data: ')) {
            const jsonPayload = line.replace('data: ', '').trim();
            if (!jsonPayload) continue;

            try {
              const event = JSON.parse(jsonPayload);

              if (event.type === 'metadata') {
                if (event.session_id && !currentSessionId) {
                  setCurrentSessionId(event.session_id);
                }
                setMessages(prev => {
                  const updated = [...prev];
                  const lastMsg = updated[updated.length - 1];
                  if (lastMsg && lastMsg.role === 'assistant') {
                    lastMsg.sources = event.sources;
                  }
                  return updated;
                });
              } else if (event.type === 'token') {
                streamedBuffer += event.token;
                setMessages(prev => {
                  const updated = [...prev];
                  const lastMsg = updated[updated.length - 1];
                  if (lastMsg && lastMsg.role === 'assistant') {
                    lastMsg.content = streamedBuffer;
                  }
                  return updated;
                });

                // Live artifact extraction
                const liveArtifact = extractArtifact(streamedBuffer);
                if (liveArtifact) {
                  setActiveArtifact(liveArtifact);
                }
              } else if (event.type === 'done') {
                const finalArtifact = extractArtifact(streamedBuffer);
                if (finalArtifact) {
                  setActiveArtifact(finalArtifact);
                }
              }
            } catch (pErr) {
              console.error("Chunk parsing error:", pErr);
            }
          }
        }
      }
    } catch (err) {
      setMessages(prev => [
        ...prev.slice(0, -1),
        { role: 'assistant', content: `Error: ${err.message}` }
      ]);
    } finally {
      setLoading(false);
      fetchSessions();
    }
  };



  // RENDER INTERFACE
  return (
    <div className="flex h-screen w-screen bg-[#030712] text-gray-100 overflow-hidden font-sans select-none">
      
      {/* 1. LEFT SIDEBAR */}
      <div className="w-64 bg-[#090d16] border-r border-gray-800/80 flex flex-col justify-between p-4 shrink-0 h-full">
        <div className="flex flex-col h-full overflow-hidden">
          
          {/* Header & New Chat */}
          <div className="flex items-center justify-between pb-4 border-b border-gray-800/80 shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white shadow-md">
                L
              </div>
              <span className="font-semibold text-sm tracking-wide text-gray-100">Lenny Assistant</span>
            </div>
            <button
              onClick={createNewSession}
              className="px-2.5 py-1 text-xs font-medium bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 rounded-lg transition"
            >
              + New
            </button>
          </div>

          {/* Session History List */}
          <div className="flex-1 overflow-y-auto my-3 space-y-1 pr-1 select-text">
            <p className="text-[10px] uppercase font-bold text-gray-400 px-2 py-1">Recent Chats</p>
            {sessions.map(s => (
              <button
                key={s.id}
                onClick={() => selectSession(s.id)}
                className={`w-full text-left px-3 py-2 text-xs rounded-lg flex items-center gap-2.5 truncate transition ${
                  currentSessionId === s.id
                    ? 'bg-indigo-600/20 text-indigo-300 font-medium border border-indigo-500/30'
                    : 'text-gray-400 hover:bg-gray-800/60 hover:text-gray-200'
                }`}
              >
                <span>💬</span>
                <span className="truncate">{s.title || "Chat Session"}</span>
              </button>
            ))}
          </div>

          {/* LLM Engine Switcher */}
          <div className="border-t border-gray-800/80 pt-3 shrink-0">
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
              Inference Engine
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 text-xs rounded-lg px-2.5 py-2 text-gray-200 outline-none focus:border-indigo-500 transition"
            >
              <option value="ollama">⚡ Local Ollama (Llama 3.2)</option>
              <option value="anthropic">🧠 Anthropic Claude 3.5</option>
              <option value="openai">🤖 OpenAI GPT-4o</option>
            </select>
          </div>
        </div>
      </div>

      {/* 2. CENTER CHAT INTERFACE */}
      <div className="flex-1 flex flex-col h-full bg-[#030712] overflow-hidden">
        
        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-6 py-8 space-y-6 select-text">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-2xl mb-4">
                🎙️
              </div>
              <h2 className="text-base font-semibold text-gray-200">The Lenny Growth Assistant</h2>
              <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
                Grounded PM & growth frameworks from 260+ episodes of Lenny's Podcast.
              </p>
            </div>
          )}

          {messages.map((m, idx) => {
            const messageArtifact = m.role === 'assistant' ? extractArtifact(m.content) : null;
            const textContent = m.role === 'assistant' ? getCleanText(m.content) : m.content;

            return (
              <div key={idx} className={`flex gap-3 max-w-3xl mx-auto w-full ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-indigo-600 text-white rounded-br-sm shadow-md'
                    : 'bg-[#0d1322] border border-gray-800/80 text-gray-200 rounded-bl-sm shadow-sm w-full'
                }`}>
                  {/* Clean Text Output */}
                  {textContent && (
                    <div className="whitespace-pre-wrap">{textContent}</div>
                  )}

                  {loading && idx === messages.length - 1 && !m.content && (
                    <span className="text-gray-400">Generating response...</span>
                  )}

                  {/* Open Artifact Card Trigger */}
                  {messageArtifact && (
                    <div className="mt-3 p-3 rounded-xl bg-[#090d16] border border-indigo-500/30 flex items-center justify-between shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 text-sm">
                          📦
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-gray-200">{messageArtifact.title || "Generated Artifact"}</p>
                          <p className="text-[10px] text-gray-400 uppercase font-mono">{messageArtifact.type || "HTML"} • Drag border to resize</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setActiveArtifact(messageArtifact)}
                        className="px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg shadow transition flex items-center gap-1"
                      >
                        <span>{activeArtifact ? 'Viewing' : 'Open Artifact'}</span>
                        <span>→</span>
                      </button>
                    </div>
                  )}

                  {/* Sources Citations */}
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-gray-800/80">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">Sources Cited:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {m.sources.map((s, sIdx) => (
                          <a
                            key={sIdx}
                            href={s.youtube_url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gray-900 border border-gray-700/60 text-[11px] text-indigo-400 hover:text-indigo-300 hover:border-indigo-500/50 transition"
                          >
                            <span>🔗 {s.guest}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form Bar */}
        <div className="p-4 bg-[#090d16] border-t border-gray-800/80 shrink-0">
          <form onSubmit={handleSend} className="max-w-3xl mx-auto relative flex items-center">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a PM strategy question or request an artifact..."
              className="w-full bg-[#030712] border border-gray-700 rounded-xl pl-4 pr-20 py-3 text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-indigo-500 shadow-inner select-text"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="absolute right-2 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white shadow transition"
            >
              {loading ? '...' : 'Send'}
            </button>
          </form>
        </div>
      </div>

      {/* 3. RESIZABLE RIGHT-SIDE ARTIFACT VIEWER */}
      {activeArtifact && (
        <ArtifactViewer
          artifact={activeArtifact}
          widthPercent={artifactWidthPercent}
          onResizeStart={handleMouseDown}
          onClose={() => setActiveArtifact(null)}
        />
      )}
    </div>
  );
}