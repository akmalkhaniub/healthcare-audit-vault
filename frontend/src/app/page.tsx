"use client";

import { useState, useEffect, useRef } from "react";

interface Document {
  id: string;
  title: string;
  patient_id: string;
  created_at: string;
}

interface Message {
  role: "user" | "ai";
  content: string;
}

export default function VaultDashboard() {
  const [token, setToken] = useState<string | null>(null);
  const [patientId, setPatientId] = useState("PATIENT-001");
  const [docs, setDocs] = useState<Document[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (token) fetchDocs();
  }, [token, patientId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const fetchDocs = async () => {
    const res = await fetch(`http://localhost:5001/api/docs?patientId=${patientId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) setDocs(await res.json());
  };

  const handleLogin = async () => {
    // For demo purposes, we'll auto-register/login
    const res = await fetch("http://localhost:5001/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@vault.care", password: "password123" })
    });
    if (res.ok) {
      const data = await res.json();
      setToken(data.token);
    } else {
      // Try registering if login fails
      await fetch("http://localhost:5001/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@vault.care", name: "Admin User", password: "password123", role: "ADMIN" })
      });
      handleLogin();
    }
  };

  const uploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", e.target.files[0]);
    formData.append("title", e.target.files[0].name);
    formData.append("patientId", patientId);

    await fetch("http://localhost:5001/api/docs/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    setIsUploading(false);
    fetchDocs();
  };

  const askQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    const userMsg = { role: "user" as const, content: question };
    setMessages(prev => [...prev, userMsg]);
    setQuestion("");
    setIsAnswering(true);

    const res = await fetch("http://localhost:5001/api/docs/ask", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ patientId, question: userMsg.content })
    });

    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let aiContent = "";

    setMessages(prev => [...prev, { role: "ai", content: "" }]);

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split("\n\n");

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const dataStr = line.replace("data: ", "");
          if (dataStr === "[DONE]") break;
          try {
            const { content } = JSON.parse(dataStr);
            aiContent += content;
            setMessages(prev => {
              const last = prev[prev.length - 1];
              return [...prev.slice(0, -1), { ...last, content: aiContent }];
            });
          } catch (e) {}
        }
      }
    }
    setIsAnswering(false);
  };

  if (!token) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#05070a]">
        <div className="vault-card p-8 text-center max-w-md">
          <h1 className="text-2xl font-bold mb-4">🛡️ Healthcare Audit Vault</h1>
          <p className="text-sm text-gray-400 mb-6">
            Secure, HIPAA-compliant document storage with immutable audit logging and AI Q&A.
          </p>
          <button onClick={handleLogin} className="w-full bg-[#238636] hover:bg-[#2ea043] py-2 rounded-lg font-semibold transition-colors">
            Enter Vault
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#05070a]">
      {/* Sidebar: Documents */}
      <aside className="w-80 border-r border-[#30363d] flex flex-col">
        <div className="p-4 border-b border-[#30363d]">
          <h2 className="font-bold flex items-center gap-2">📂 Documents</h2>
          <input
            type="text"
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            className="mt-3 w-full bg-[#0d1117] border border-[#30363d] rounded p-1.5 text-xs focus:border-[#238636] outline-none"
            placeholder="Patient ID"
          />
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {docs.map(doc => (
            <div key={doc.id} className="vault-card p-3 text-xs hover:border-[#238636] cursor-pointer transition-colors">
              <p className="font-semibold truncate">{doc.title}</p>
              <p className="text-gray-500 mt-1">{new Date(doc.created_at).toLocaleDateString()}</p>
            </div>
          ))}
          {isUploading && <div className="text-center text-xs text-gray-500 animate-pulse">Uploading and indexing...</div>}
        </div>
        <div className="p-4 border-t border-[#30363d]">
          <label className="block w-full bg-[#238636] hover:bg-[#2ea043] py-2 rounded-lg text-center text-xs font-semibold cursor-pointer transition-colors">
            Upload Document
            <input type="file" className="hidden" onChange={uploadFile} accept=".pdf,.txt" />
          </label>
        </div>
      </aside>

      {/* Main: Chat */}
      <main className="flex-1 flex flex-col">
        <header className="p-4 border-b border-[#30363d] flex justify-between items-center bg-[#0d1117]">
          <div>
            <h1 className="font-bold">Patient Q&A Assist</h1>
            <p className="text-[10px] text-gray-500">Context: {patientId} • pgvector Semantic Search enabled</p>
          </div>
          <div className="audit-tag">IMMUTABLE LOGGING ACTIVE</div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col space-y-4 bg-[#05070a]">
          {messages.length === 0 && (
            <div className="text-center mt-20">
              <p className="text-2xl mb-4">🩺</p>
              <p className="text-sm text-gray-400">Ask a question about the uploaded patient documents.</p>
              <p className="text-[10px] text-gray-600 mt-2 italic">Every query is immutably logged for audit compliance.</p>
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`chat-bubble ${msg.role === "ai" ? "chat-bubble-ai self-start" : "chat-bubble-user self-end"}`}>
              {msg.content || (isAnswering && i === messages.length - 1 ? "..." : "")}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        <form onSubmit={askQuestion} className="p-4 border-t border-[#30363d] bg-[#0d1117]">
          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="flex-1 bg-[#05070a] border border-[#30363d] rounded-lg px-4 py-2 text-sm focus:border-[#238636] outline-none"
              placeholder={`Ask about ${patientId}'s care plan...`}
              disabled={isAnswering}
            />
            <button
              type="submit"
              disabled={isAnswering}
              className="bg-[#238636] hover:bg-[#2ea043] px-6 py-2 rounded-lg font-semibold text-sm transition-colors disabled:opacity-50"
            >
              Ask
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
