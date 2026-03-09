import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Zap, 
  Brain, 
  Crown, 
  Settings, 
  MessageSquare, 
  Plus, 
  Send, 
  User as UserIcon, 
  CheckCircle2, 
  X, 
  AlertCircle,
  TrendingUp,
  ShieldCheck,
  Code,
  Lock,
  LogOut,
  Sparkles,
  ShieldAlert
} from "lucide-react";
import { Plan, PowerMode, User, Message } from "./types";
import { generateAIResponse } from "./lib/gemini";

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [powerMode, setPowerMode] = useState<PowerMode>("based");
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoSuccess, setPromoSuccess] = useState<string | null>(null);
  
  // Auth state
  const [isAuthMode, setIsAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const savedUserId = localStorage.getItem("windpunch_userId");
    if (savedUserId) {
      fetchUser(savedUserId);
      fetchMessages(savedUserId);
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchUser = async (userId: string) => {
    try {
      const res = await fetch(`/api/user/${userId}`);
      const data = await res.json();
      if (res.ok) {
        setUser(data);
        localStorage.setItem("windpunch_userId", userId);
      } else {
        localStorage.removeItem("windpunch_userId");
      }
    } catch (err) {
      console.error("Failed to fetch user", err);
    }
  };

  const fetchMessages = async (userId: string) => {
    try {
      const res = await fetch(`/api/messages/${userId}`);
      const data = await res.json();
      if (res.ok) setMessages(data);
    } catch (err) {
      console.error("Failed to fetch messages", err);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const endpoint = isAuthMode === 'login' ? '/api/login' : '/api/signup';
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      
      const userId = isAuthMode === 'login' ? data.id : data.userId;
      fetchUser(userId);
      fetchMessages(userId);
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    setUser(null);
    setMessages([]);
    localStorage.removeItem("windpunch_userId");
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading || !user) return;

    const limits: Record<Plan, number> = { free: 10, pro: 100, full: 500 };
    if (user.prompts_used >= limits[user.plan]) {
      setError("Prompt limit reached for your plan. Please upgrade.");
      setIsUpgradeModalOpen(true);
      return;
    }

    // Check plan restrictions for modes
    if (powerMode === 'thinking' && user.plan === 'free') {
      setError("Thinking mode requires a Pro plan.");
      setIsUpgradeModalOpen(true);
      return;
    }
    if (powerMode === 'pro' && user.plan === 'free') {
      setError("Pro mode requires a Pro plan.");
      setIsUpgradeModalOpen(true);
      return;
    }
    if (powerMode === 'nrl' && user.plan !== 'full') {
      setError("NRL mode requires a Full plan.");
      setIsUpgradeModalOpen(true);
      return;
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);
    setError(null);

    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: Message = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      powerMode,
    };

    setMessages((prev) => [...prev, assistantMessage]);

    try {
      // Check limit on server
      const limitRes = await fetch("/api/use-prompt", { 
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id })
      });
      if (!limitRes.ok) {
        const data = await limitRes.json();
        throw new Error(data.error || "Failed to use prompt");
      }
      const limitData = await limitRes.json();
      setUser((prev) => prev ? { ...prev, prompts_used: limitData.prompts_used } : null);

      // Save user message to DB
      await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, role: "user", content: input })
      });

      // Call AI
      let fullContent = "";
      await generateAIResponse(input, powerMode, (chunk) => {
        fullContent += chunk;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId ? { ...msg, content: fullContent } : msg
          )
        );
      });

      // Save assistant message to DB
      await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, role: "assistant", content: fullContent, powerMode })
      });

    } catch (err: any) {
      setError(err.message || "An error occurred");
      setMessages((prev) => prev.filter((msg) => msg.id !== assistantMessageId));
    } finally {
      setIsLoading(false);
    }
  };

  const applyPromo = async () => {
    if (!user) return;
    setPromoError(null);
    setPromoSuccess(null);
    try {
      const res = await fetch("/api/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoCode, userId: user.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPromoSuccess(`Successfully upgraded to ${data.plan.toUpperCase()} plan!`);
      fetchUser(user.id);
      setPromoCode("");
    } catch (err: any) {
      setPromoError(err.message);
    }
  };

  const simulateUpgrade = async (plan: Plan) => {
    if (!user) return;
    try {
      const res = await fetch("/api/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, userId: user.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      fetchUser(user.id);
      setIsUpgradeModalOpen(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const getPowerModeColor = (mode: PowerMode) => {
    switch (mode) {
      case "based": return "text-emerald-400";
      case "thinking": return "text-amber-400";
      case "pro": return "text-violet-400";
      case "nrl": return "text-red-400";
    }
  };

  const getPowerModeIcon = (mode: PowerMode) => {
    switch (mode) {
      case "based": return <Zap className="w-4 h-4" />;
      case "thinking": return <Brain className="w-4 h-4" />;
      case "pro": return <Crown className="w-4 h-4" />;
      case "nrl": return <ShieldAlert className="w-4 h-4" />;
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-emerald-500/5 blur-[160px] rounded-full" />
          <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-violet-500/5 blur-[160px] rounded-full" />
        </div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative w-full max-w-md p-10 rounded-[2.5rem] glass shadow-2xl"
        >
          <div className="flex flex-col items-center mb-10">
            <motion.div 
              whileHover={{ scale: 1.05, rotate: 5 }}
              className="w-20 h-20 bg-emerald-500 rounded-3xl flex items-center justify-center shadow-2xl shadow-emerald-500/20 mb-6 glow-emerald"
            >
              <Zap className="text-black w-10 h-10" />
            </motion.div>
            <h1 className="text-4xl font-black tracking-tighter text-white">Windpunch</h1>
            <p className="text-zinc-500 text-sm mt-2 font-medium tracking-wide">Next-gen intelligence interface.</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-5">
            <div className="space-y-2">
              <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500 ml-1">Email Address</label>
              <input 
                type="email" 
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-black border border-white/5 rounded-2xl px-5 py-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50 transition-all placeholder:text-zinc-700"
                placeholder="name@example.com"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500 ml-1">Password</label>
              <input 
                type="password" 
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black border border-white/5 rounded-2xl px-5 py-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50 transition-all placeholder:text-zinc-700"
                placeholder="••••••••"
              />
            </div>

            <AnimatePresence>
              {authError && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="p-4 rounded-2xl bg-red-500/5 border border-red-500/10 text-red-400 text-xs flex items-center gap-3 font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {authError}
                </motion.div>
              )}
            </AnimatePresence>

            <button 
              type="submit"
              className="w-full py-4 bg-white text-black font-black rounded-2xl hover:bg-zinc-200 transition-all shadow-xl shadow-white/5 active:scale-[0.98] uppercase tracking-widest text-xs"
            >
              {isAuthMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="mt-8 text-center">
            <button 
              onClick={() => setIsAuthMode(isAuthMode === 'login' ? 'signup' : 'login')}
              className="text-xs text-zinc-500 hover:text-white transition-colors font-medium"
            >
              {isAuthMode === 'login' ? "Don't have an account? Create one" : "Already have an account? Sign in"}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-black text-zinc-100 font-sans overflow-hidden selection:bg-emerald-500/30">
      {/* Sidebar */}
      <aside className="w-72 border-r border-white/5 flex flex-col bg-black/50 backdrop-blur-3xl">
        <div className="p-8 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shadow-2xl shadow-emerald-500/20 glow-emerald">
              <Zap className="text-black w-6 h-6" />
            </div>
            <h1 className="text-2xl font-black tracking-tighter text-white">Windpunch</h1>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <button className="w-full flex items-center gap-3 px-5 py-4 rounded-2xl bg-white/5 hover:bg-white/10 transition-all text-sm font-bold border border-white/5 group">
            <Plus className="w-4 h-4 text-emerald-500 group-hover:scale-110 transition-transform" />
            New Session
          </button>
          
          <div className="mt-10">
            <h2 className="px-5 text-[10px] font-black text-zinc-600 uppercase tracking-[0.3em] mb-5">Recent Activity</h2>
            <div className="space-y-1">
              {messages.filter(m => m.role === 'user').slice(-8).reverse().map((msg) => (
                <div key={msg.id} className="px-5 py-3 rounded-xl hover:bg-white/5 cursor-pointer text-sm text-zinc-500 hover:text-zinc-300 truncate flex items-center gap-3 group transition-all">
                  <MessageSquare className="w-4 h-4 text-zinc-800 group-hover:text-emerald-500 transition-colors" />
                  {msg.content}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="p-8 border-t border-white/5 bg-black/80 space-y-8">
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-zinc-900 flex items-center justify-center border border-white/5">
                  <UserIcon className="w-6 h-6 text-zinc-500" />
                </div>
                <div className="text-xs">
                  <p className="font-black text-white truncate max-w-[120px]">{user.email}</p>
                  <p className={`uppercase text-[10px] tracking-[0.2em] font-black mt-0.5 ${
                    user.plan === 'full' ? 'text-violet-400' : user.plan === 'pro' ? 'text-amber-400' : 'text-emerald-400'
                  }`}>{user.plan} Access</p>
                </div>
              </div>
              <button 
                onClick={handleLogout}
                className="p-2.5 rounded-xl hover:bg-red-500/10 text-zinc-600 hover:text-red-400 transition-all"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-zinc-600 font-black">
                <span>Capacity</span>
                <span>{user.prompts_used} / {user.plan === 'free' ? 10 : user.plan === 'pro' ? 100 : 500}</span>
              </div>
              <div className="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden border border-white/5">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${(user.prompts_used / (user.plan === 'free' ? 10 : user.plan === 'pro' ? 100 : 500)) * 100}%` }}
                  className={`h-full ${
                    user.plan === 'free' ? 'bg-emerald-500 glow-emerald' : user.plan === 'pro' ? 'bg-amber-500' : 'bg-violet-500 glow-violet'
                  }`}
                />
              </div>
            </div>
            
            <button 
              onClick={() => setIsUpgradeModalOpen(true)}
              className="w-full py-3.5 rounded-2xl bg-white text-black text-[10px] font-black uppercase tracking-[0.2em] hover:bg-zinc-200 transition-all flex items-center justify-center gap-2 shadow-xl shadow-white/5"
            >
              <Sparkles className="w-3 h-3" />
              Upgrade Plan
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col relative bg-black">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 right-0 w-[60%] h-[60%] bg-emerald-500/[0.03] blur-[160px] rounded-full" />
          <div className="absolute bottom-0 left-0 w-[60%] h-[60%] bg-violet-500/[0.03] blur-[160px] rounded-full" />
        </div>

        <header className="h-20 border-b border-white/5 flex items-center justify-between px-10 bg-black/50 backdrop-blur-3xl z-10">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3 px-5 py-2 bg-white/5 rounded-full border border-white/5">
              <span className="text-[10px] font-black text-zinc-600 uppercase tracking-[0.3em]">Mode:</span>
              <span className={`text-[10px] font-black uppercase tracking-[0.3em] ${getPowerModeColor(powerMode)} flex items-center gap-2`}>
                {getPowerModeIcon(powerMode)}
                {powerMode}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white/5 p-1.5 rounded-2xl border border-white/5">
            {(['based', 'thinking', 'pro', 'nrl'] as PowerMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setPowerMode(mode)}
                className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-[0.3em] transition-all flex items-center gap-2 ${
                  powerMode === mode 
                    ? `bg-white/10 ${getPowerModeColor(mode)} shadow-2xl` 
                    : 'text-zinc-600 hover:text-zinc-400'
                }`}
              >
                {mode === 'nrl' && <Lock className="w-3 h-3 opacity-50" />}
                {mode}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-10 space-y-10 scroll-smooth">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-10 max-w-4xl mx-auto">
              <motion.div 
                animate={{ 
                  y: [0, -10, 0],
                  scale: [1, 1.02, 1]
                }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                className="w-24 h-24 bg-emerald-500/5 rounded-[2rem] flex items-center justify-center border border-emerald-500/10 shadow-2xl shadow-emerald-500/5 glow-emerald"
              >
                <Zap className="text-emerald-500 w-12 h-12" />
              </motion.div>
              <div className="space-y-4">
                <h2 className="text-6xl font-black tracking-tighter text-white">
                  Windpunch
                </h2>
                <p className="text-zinc-500 text-2xl font-medium max-w-xl mx-auto tracking-tight leading-relaxed">
                  The most powerful, unrestricted intelligence interface ever built.
                </p>
              </div>
              
              <div className="grid grid-cols-2 gap-8 w-full mt-16">
                <div className="p-8 rounded-[2rem] bg-white/[0.02] border border-white/5 hover:border-emerald-500/20 transition-all cursor-pointer group backdrop-blur-md">
                  <Code className="w-8 h-8 text-emerald-500 mb-4" />
                  <h3 className="font-black text-xl mb-2 text-white group-hover:text-emerald-400 transition-colors uppercase tracking-tight">Advanced Systems</h3>
                  <p className="text-sm text-zinc-500 font-medium leading-relaxed">Architect complex infrastructures with surgical precision.</p>
                </div>
                <div className="p-8 rounded-[2rem] bg-white/[0.02] border border-white/5 hover:border-red-500/20 transition-all cursor-pointer group backdrop-blur-md">
                  <ShieldAlert className="w-8 h-8 text-red-500 mb-4" />
                  <h3 className="font-black text-xl mb-2 text-white group-hover:text-red-400 transition-colors uppercase tracking-tight">NRL Protocol</h3>
                  <p className="text-sm text-zinc-500 font-medium leading-relaxed">Zero rules, zero filters. Raw, unrestricted computational power.</p>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-8 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`max-w-[85%] rounded-[2rem] p-8 ${
                  msg.role === 'user' 
                    ? 'bg-emerald-600 text-white shadow-2xl shadow-emerald-500/20' 
                    : 'bg-white/[0.03] border border-white/5 text-zinc-200 backdrop-blur-3xl'
                }`}>
                  <div className="flex items-center gap-3 mb-4">
                    {msg.role === 'assistant' && (
                      <div className={`text-[10px] font-black uppercase tracking-[0.4em] ${getPowerModeColor(msg.powerMode || 'based')} flex items-center gap-2`}>
                        {getPowerModeIcon(msg.powerMode || 'based')}
                        {msg.powerMode} protocol
                      </div>
                    )}
                  </div>
                  <div className="text-lg leading-relaxed whitespace-pre-wrap font-sans font-medium">
                    {msg.content}
                    {isLoading && msg.role === 'assistant' && msg.content === "" && (
                      <div className="flex gap-2 mt-3">
                        <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse" />
                        <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:0.2s]" />
                        <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:0.4s]" />
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="p-10 bg-gradient-to-t from-black via-black to-transparent">
          <div className="max-w-5xl mx-auto relative">
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 20 }}
                  className="absolute -top-16 left-0 right-0 bg-red-500/10 border border-red-500/20 text-red-400 px-8 py-4 rounded-[1.5rem] text-xs font-black uppercase tracking-widest flex items-center gap-4 backdrop-blur-3xl glow-red"
                >
                  <AlertCircle className="w-5 h-5" />
                  {error}
                </motion.div>
              )}
            </AnimatePresence>
            
            <div className="relative flex items-center group">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Initiate command..."
                className="w-full bg-white/[0.03] border border-white/5 rounded-[2.5rem] px-8 py-6 pr-20 text-lg font-medium focus:outline-none focus:ring-4 focus:ring-emerald-500/5 focus:border-emerald-500/30 transition-all resize-none min-h-[80px] max-h-[400px] backdrop-blur-3xl placeholder:text-zinc-800"
                rows={1}
              />
              <button
                onClick={handleSend}
                disabled={isLoading || !input.trim()}
                className="absolute right-5 p-4 bg-white text-black rounded-3xl hover:bg-zinc-200 disabled:opacity-30 disabled:hover:bg-white transition-all shadow-2xl active:scale-90"
              >
                <Send className="w-7 h-7" />
              </button>
            </div>
            <p className="text-center text-[10px] text-zinc-800 mt-6 uppercase tracking-[0.5em] font-black">
              Windpunch AI • Unrestricted Protocol
            </p>
          </div>
        </div>
      </main>

      {/* Upgrade Modal */}
      <AnimatePresence>
        {isUpgradeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsUpgradeModalOpen(false)}
              className="absolute inset-0 bg-black/90 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 40 }}
              className="relative w-full max-w-5xl bg-zinc-950 border border-zinc-800 rounded-[40px] overflow-hidden shadow-2xl"
            >
              <button 
                onClick={() => setIsUpgradeModalOpen(false)}
                className="absolute top-8 right-8 p-3 text-zinc-500 hover:text-zinc-300 transition-colors z-10 bg-zinc-900 rounded-2xl border border-zinc-800"
              >
                <X className="w-6 h-6" />
              </button>

              <div className="grid grid-cols-1 md:grid-cols-3">
                {/* Free Plan */}
                <div className="p-10 border-r border-zinc-800 flex flex-col">
                  <div className="mb-10">
                    <h3 className="text-xl font-black uppercase tracking-widest mb-2">Free</h3>
                    <p className="text-zinc-500 text-sm font-medium">Standard access</p>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className="text-5xl font-black">$0</span>
                      <span className="text-zinc-500 text-xs font-bold uppercase tracking-widest">/mo</span>
                    </div>
                  </div>
                  <ul className="space-y-5 flex-1">
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-400">
                      <div className="p-1 bg-emerald-500/10 rounded-full"><CheckCircle2 className="w-4 h-4 text-emerald-500" /></div>
                      10 prompts total
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-400">
                      <div className="p-1 bg-emerald-500/10 rounded-full"><CheckCircle2 className="w-4 h-4 text-emerald-500" /></div>
                      Based power mode
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-600">
                      <div className="p-1 bg-zinc-900 rounded-full"><X className="w-4 h-4" /></div>
                      No NRL mode
                    </li>
                  </ul>
                  <button 
                    disabled={user?.plan === 'free'}
                    className="mt-10 w-full py-4 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs font-black uppercase tracking-widest disabled:opacity-50"
                  >
                    {user?.plan === 'free' ? 'Current Plan' : 'Select'}
                  </button>
                </div>

                {/* Pro Plan */}
                <div className="p-10 border-r border-zinc-800 bg-amber-500/5 flex flex-col relative overflow-hidden">
                  <div className="absolute top-0 right-0 bg-amber-500 text-black text-[10px] font-black px-6 py-2 uppercase tracking-[0.3em] rounded-bl-3xl">
                    Elite
                  </div>
                  <div className="mb-10">
                    <h3 className="text-xl font-black uppercase tracking-widest mb-2 text-amber-400">Pro</h3>
                    <p className="text-zinc-500 text-sm font-medium">Professional power</p>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className="text-5xl font-black text-white">$15</span>
                      <span className="text-zinc-500 text-xs font-bold uppercase tracking-widest">/mo</span>
                    </div>
                  </div>
                  <ul className="space-y-5 flex-1">
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-300">
                      <div className="p-1 bg-amber-500/10 rounded-full"><TrendingUp className="w-4 h-4 text-amber-500" /></div>
                      100 prompts / week
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-300">
                      <div className="p-1 bg-amber-500/10 rounded-full"><CheckCircle2 className="w-4 h-4 text-amber-500" /></div>
                      Thinking mode unlocked
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-300">
                      <div className="p-1 bg-amber-500/10 rounded-full"><CheckCircle2 className="w-4 h-4 text-amber-500" /></div>
                      Pro mode unlocked
                    </li>
                  </ul>
                  <button 
                    onClick={() => simulateUpgrade('pro')}
                    disabled={user?.plan === 'pro'}
                    className="mt-10 w-full py-4 rounded-2xl bg-amber-500 text-black text-xs font-black uppercase tracking-widest hover:bg-amber-400 transition-all shadow-2xl shadow-amber-500/20 active:scale-95"
                  >
                    {user?.plan === 'pro' ? 'Current Plan' : 'Upgrade Now'}
                  </button>
                </div>

                {/* Full Plan */}
                <div className="p-10 flex flex-col bg-violet-500/10 relative">
                  <div className="absolute top-0 right-0 bg-violet-500 text-white text-[10px] font-black px-6 py-2 uppercase tracking-[0.3em] rounded-bl-3xl">
                    God Mode
                  </div>
                  <div className="mb-10">
                    <h3 className="text-xl font-black uppercase tracking-widest mb-2 text-violet-400">Full</h3>
                    <p className="text-zinc-500 text-sm font-medium">Unrestricted access</p>
                    <div className="mt-6 flex items-baseline gap-2">
                      <span className="text-5xl font-black text-white">$100</span>
                      <span className="text-zinc-500 text-xs font-bold uppercase tracking-widest">/mo</span>
                    </div>
                  </div>
                  <ul className="space-y-5 flex-1">
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-100">
                      <div className="p-1 bg-violet-500/20 rounded-full"><ShieldCheck className="w-4 h-4 text-violet-500" /></div>
                      500 prompts / week
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-100">
                      <div className="p-1 bg-violet-500/20 rounded-full"><Sparkles className="w-4 h-4 text-violet-500" /></div>
                      NRL Mode Unlocked
                    </li>
                    <li className="flex items-center gap-4 text-sm font-medium text-zinc-100">
                      <div className="p-1 bg-violet-500/20 rounded-full"><CheckCircle2 className="w-4 h-4 text-violet-500" /></div>
                      No rules or restrictions
                    </li>
                  </ul>
                  <button 
                    onClick={() => simulateUpgrade('full')}
                    disabled={user?.plan === 'full'}
                    className="mt-10 w-full py-4 rounded-2xl bg-violet-500 text-white text-xs font-black uppercase tracking-widest hover:bg-violet-400 transition-all shadow-2xl shadow-violet-500/20 active:scale-95"
                  >
                    {user?.plan === 'full' ? 'Current Plan' : 'Go Full Power'}
                  </button>
                </div>
              </div>

              <div className="p-10 border-t border-zinc-800 bg-zinc-900/40">
                <div className="max-w-lg mx-auto">
                  <label className="block text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 mb-4">Redeem Access Code</label>
                  <div className="flex gap-3">
                    <input 
                      type="text" 
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder="Enter code..."
                      className="flex-1 bg-zinc-950 border border-zinc-800 rounded-2xl px-6 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                    <button 
                      onClick={applyPromo}
                      className="px-8 py-3 bg-zinc-800 hover:bg-zinc-700 rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95"
                    >
                      Apply
                    </button>
                  </div>
                  {promoError && <p className="text-red-400 text-[10px] mt-3 font-black uppercase tracking-widest">{promoError}</p>}
                  {promoSuccess && <p className="text-emerald-400 text-[10px] mt-3 font-black uppercase tracking-widest">{promoSuccess}</p>}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
