'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { useUser, useAuth } from '@clerk/nextjs';

type Message = {
  role: 'user' | 'assistant';
  message: string;
  timestamp?: string;
};

export default function DocumentChat() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [docId, setDocId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  const [query, setQuery] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentResponse, setCurrentResponse] = useState('');

  const [messages, setMessages] = useState<Message[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, currentResponse, scrollToBottom]);

  // Load chat history once user is loaded
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user?.id) return;

    let mounted = true;

    const loadHistory = async () => {
      try {
        setHistoryLoading(true);
        const token = await getToken();
        const res = await axios.get<Message[]>('http://127.0.0.1:8080/history', {
          params: { user_id: user.id },
          headers: { Authorization: `Bearer ${token}` },
        });

        if (mounted) {
          setMessages(res.data);
        }
      } catch (err) {
        console.error('Failed to load history:', err);
      } finally {
        if (mounted) setHistoryLoading(false);
      }
    };

    loadHistory();

    return () => {
      mounted = false;
    };
  }, [isLoaded, isSignedIn, user?.id, getToken]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setDocId(null); // reset previous doc
    }
  };

  const uploadDocument = async () => {
    if (!file || !user?.id) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const token = await getToken();
      console.log('Token:', token ? 'Present' : 'Missing');
      
      const res = await axios.post<{ doc_id: number }>(
        'http://127.0.0.1:8080/upload',
        formData,
        {
          params: { user_id: user.id, token: token || '' },
          headers: { 
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setDocId(res.data.doc_id);
      alert('Document uploaded successfully!');
    } catch (err) {
      console.error('Upload failed:', err);
      alert('Failed to upload document');
    } finally {
      setUploading(false);
    }
  };

  const sendMessage = useCallback(async () => {
    if (!query.trim() || !docId || !user?.id || isStreaming) return;

    // Add user message immediately
    setMessages((prev) => [
      ...prev,
      { role: 'user', message: query.trim(), timestamp: new Date().toISOString() },
    ]);

    const question = query.trim();
    setQuery('');
    setCurrentResponse('');
    setIsStreaming(true);

    try {
      const token = await getToken();
      const url = `http://127.0.0.1:8080/chat?${new URLSearchParams({
        query: question,
        doc_id: String(docId),
        user_id: user.id,
        token: token || '',
      })}`;

      const es = new EventSource(url);
      eventSourceRef.current = es;

      let buffer = '';

      es.onmessage = (e) => {
        buffer += e.data;
        setCurrentResponse(buffer);
      };

      es.onerror = () => {
        es.close();
        eventSourceRef.current = null;

        // Save complete message when stream ends
        if (buffer.trim()) {
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', message: buffer.trim(), timestamp: new Date().toISOString() },
          ]);
        }

        setCurrentResponse('');
        setIsStreaming(false);
      };

      // Optional: cleanup on unmount / new message
      return () => {
        es.close();
      };
    } catch (err) {
      console.error('Failed to send message:', err);
      setIsStreaming(false);
    }
  }, [query, docId, user?.id, isStreaming, getToken]);

  // Cleanup EventSource on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const canAsk = !!docId && !!query.trim() && !isStreaming;

  if (!isLoaded) return <div className="p-8 text-center">Loading user...</div>;
  if (!isSignedIn) return <div className="p-8 text-center">Please sign in to continue</div>;

  return (
    <div className="flex flex-col h-screen max-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Document Chat</h1>
        <div className="text-sm text-gray-500">
          {user.firstName || user.username || 'User'}
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar - Upload */}
        <div className="w-80 border-r bg-white p-6 flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Upload Document
            </label>
            <input
              type="file"
              onChange={handleFileChange}
              className="block w-full text-sm text-gray-500
                file:mr-4 file:py-2 file:px-4
                file:rounded file:border-0
                file:text-sm file:font-semibold
                file:bg-blue-50 file:text-blue-700
                hover:file:bg-blue-100 cursor-pointer"
              disabled={uploading}
            />
          </div>

          <button
            onClick={uploadDocument}
            disabled={!file || uploading || !!docId}
            className={`
              px-4 py-2 rounded font-medium
              ${!file || !!docId
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : uploading
                ? 'bg-blue-400 text-white cursor-wait'
                : 'bg-blue-600 hover:bg-blue-700 text-white'}
            `}
          >
            {uploading ? 'Uploading...' : docId ? 'Document Ready' : 'Upload Document'}
          </button>

          {docId && (
            <div className="text-sm text-green-600 mt-2">
              ✓ Document is ready (ID: {docId})
            </div>
          )}
        </div>

        {/* Chat area */}
        <div className="flex-1 flex flex-col">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {historyLoading ? (
              <div className="text-center text-gray-500 py-12">Loading history...</div>
            ) : messages.length === 0 && !currentResponse ? (
              <div className="text-center text-gray-400 py-20">
                Upload a document and start asking questions
              </div>
            ) : (
              <>
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`
                        max-w-[80%] rounded-2xl px-5 py-3
                        ${msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'bg-white shadow-sm border'}
                      `}
                    >
                      <div className="whitespace-pre-wrap">{msg.message}</div>
                      {msg.timestamp && (
                        <div className="text-xs opacity-60 mt-1">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Streaming response */}
                {currentResponse && (
                  <div className="flex justify-start">
                    <div className="max-w-[80%] rounded-2xl px-5 py-3 bg-white shadow-sm border">
                      <div className="whitespace-pre-wrap">{currentResponse}</div>
                      <div className="text-xs text-gray-400 mt-1">typing...</div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          <div className="border-t bg-white p-4">
            <div className="flex gap-3 max-w-4xl mx-auto">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={docId ? "Ask a question about the document..." : "Upload a document first..."}
                disabled={!docId || isStreaming}
                className="flex-1 border rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-400"
              />
              <button
                onClick={sendMessage}
                disabled={!canAsk}
                className={`
                  px-6 py-3 rounded-lg font-medium
                  ${canAsk
                    ? 'bg-green-600 hover:bg-green-700 text-white'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'}
                `}
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}