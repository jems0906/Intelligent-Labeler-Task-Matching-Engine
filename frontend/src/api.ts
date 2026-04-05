export type Summary = {
  contributors_total: number;
  tasks_total: number;
  avg_quality_score: number;
  retention_health: number;
  open_queue: number;
  estimated_p95_latency_ms: number;
  sample_contributors: string[];
};

export type Contributor = {
  contributor_id: string;
  region: string;
  primary_skill: string;
  quality_score: number;
  throughput_per_hour: number;
  preferred_difficulty: number;
  retention_risk: number;
};

export type MatchItem = {
  task_id: string;
  required_skill: string;
  difficulty: number;
  reward_usd: number;
  eta_minutes: number;
  match_score: number;
  preview: string;
  alignment?: {
    skill_fit: number;
    difficulty_fit: number;
  };
};

export type MatchResponse = {
  contributor: Contributor;
  strategy: string;
  experiment_arm: string;
  cache_hit: boolean;
  latency_ms: number;
  matches: MatchItem[];
};

export type DifficultyResponse = {
  difficulty_score: number;
  difficulty_band: string;
  embedding_backend: string;
  text_preview: string;
};

export type GrowthResponse = {
  contributor_id: string;
  predicted_retention_probability: number;
  burnout_risk: number;
  recommended_assignment_mode: string;
  projected_weekly_tasks: number;
  avg_reward_usd: number;
  difficulty_alignment: number;
  suggested_tasks: MatchItem[];
};

export type AbSummary = {
  experiment: string;
  control: {
    arm: string;
    strategy: string;
    avg_acceptance_rate: number;
    avg_quality_lift: number;
  };
  variant: {
    arm: string;
    strategy: string;
    avg_acceptance_rate: number;
    avg_quality_lift: number;
  };
  estimated_lift: {
    retention: string;
    quality: string;
    throughput: string;
  };
};

export type AuthUser = {
  user_id: string;
  name: string;
  email: string;
  created_at: number;
};

export type AuthResponse = {
  user: AuthUser;
  access_token: string;
};

export type SavedReport = {
  report_id: string;
  user_id: string;
  name: string;
  description: string;
  report_type: string;
  payload: Record<string, unknown>;
  created_at: number;
};

export const AUTH_TOKEN_KEY = 'labeler-auth-token';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== 'undefined' ? window.localStorage.getItem(AUTH_TOKEN_KEY) : null;
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export const authStore = {
  setToken: (token: string) => window.localStorage.setItem(AUTH_TOKEN_KEY, token),
  clearToken: () => window.localStorage.removeItem(AUTH_TOKEN_KEY),
  hasToken: () => Boolean(window.localStorage.getItem(AUTH_TOKEN_KEY)),
};

export const api = {
  getSummary: () => request<Summary>('/metrics/summary'),
  getContributors: () => request<{ items: Contributor[]; total: number }>('/contributors?limit=20'),
  getABSummary: () => request<AbSummary>('/ab/summary'),
  getMatches: (contributorId: string) =>
    request<MatchResponse>('/match/request', {
      method: 'POST',
      body: JSON.stringify({ contributor_id: contributorId, top_k: 8 }),
    }),
  estimateDifficulty: (text: string, imageNuance: number) =>
    request<DifficultyResponse>('/difficulty/estimate', {
      method: 'POST',
      body: JSON.stringify({ text, image_nuance: imageNuance, instruction_steps: 4 }),
    }),
  simulateGrowth: (contributorId: string) =>
    request<GrowthResponse>('/simulate/growth', {
      method: 'POST',
      body: JSON.stringify({ contributor_id: contributorId, top_k: 8, preview_count: 4 }),
    }),
  register: (name: string, email: string, password: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => request<{ user: AuthUser }>('/auth/me'),
  getReports: () => request<{ items: SavedReport[]; total: number }>('/reports'),
  saveReport: (name: string, description: string, reportType: string, payload: Record<string, unknown>) =>
    request<{ message: string; report: SavedReport }>('/reports', {
      method: 'POST',
      body: JSON.stringify({ name, description, report_type: reportType, payload }),
    }),
  deleteReport: (reportId: string) =>
    request<{ message: string; report_id: string }>(`/reports/${reportId}`, {
      method: 'DELETE',
    }),
};
