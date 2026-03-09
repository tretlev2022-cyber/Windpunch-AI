export type Plan = 'free' | 'pro' | 'full';
export type PowerMode = 'based' | 'thinking' | 'pro' | 'nrl';

export interface User {
  id: string;
  email: string;
  plan: Plan;
  prompts_used: number;
  last_reset: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  powerMode?: PowerMode;
}
