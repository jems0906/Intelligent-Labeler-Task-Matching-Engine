import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AbSummary,
  api,
  authStore,
  AuthUser,
  Contributor,
  DifficultyResponse,
  GrowthResponse,
  MatchResponse,
  SavedReport,
  Summary,
} from './api';

const defaultPrompt =
  'Review a multilingual policy edge case with subtle image evidence, ambiguous intent, and fine-grained escalation rules.';
const autoRefreshMs = 30000;

type DifficultyFilter = 'all' | 'easy' | 'medium' | 'hard';
type SortMode = 'score' | 'reward' | 'difficulty';
type ThemeMode = 'dark' | 'light';
type DateRange = '7d' | '30d' | '90d';

function formatPercent(value?: number | null) {
  return typeof value === 'number' ? `${Math.round(value * 100)}%` : '—';
}

function scoreClass(value?: number | null) {
  if (typeof value !== 'number') {
    return 'score-0';
  }

  const bucket = Math.max(0, Math.min(100, Math.round((value * 100) / 10) * 10));
  return `score-${bucket}`;
}

function difficultyLabel(value: number) {
  if (value < 0.35) return 'Easy';
  if (value < 0.7) return 'Medium';
  return 'Hard';
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function App() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [contributors, setContributors] = useState<Contributor[]>([]);
  const [selectedContributor, setSelectedContributor] = useState('');
  const [matchData, setMatchData] = useState<MatchResponse | null>(null);
  const [difficultyText, setDifficultyText] = useState(defaultPrompt);
  const [difficultyResult, setDifficultyResult] = useState<DifficultyResponse | null>(null);
  const [growthResult, setGrowthResult] = useState<GrowthResponse | null>(null);
  const [abSummary, setAbSummary] = useState<AbSummary | null>(null);
  const [taskQuery, setTaskQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [sortBy, setSortBy] = useState<SortMode>('score');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [dateRange, setDateRange] = useState<DateRange>('7d');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authNotice, setAuthNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void bootstrap();
  }, []);

  useEffect(() => {
    if (selectedContributor) {
      void handleRecommend(selectedContributor);
    }
  }, [selectedContributor]);

  useEffect(() => {
    if (!autoRefresh) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      void bootstrap();
      if (selectedContributor) {
        void handleRecommend(selectedContributor);
      }
    }, autoRefreshMs);

    return () => window.clearInterval(timer);
  }, [autoRefresh, selectedContributor]);

  async function bootstrap() {
    setLoading(true);
    setError('');
    try {
      const [summaryResponse, contributorsResponse, abResponse] = await Promise.all([
        api.getSummary(),
        api.getContributors(),
        api.getABSummary(),
      ]);
      setSummary(summaryResponse);
      setContributors(contributorsResponse.items);
      setSelectedContributor((current) => current || contributorsResponse.items[0]?.contributor_id || '');
      setAbSummary(abResponse);

      if (authStore.hasToken()) {
        try {
          const [meResponse, reportResponse] = await Promise.all([api.getMe(), api.getReports()]);
          setCurrentUser(meResponse.user);
          setSavedReports(reportResponse.items);
        } catch {
          authStore.clearToken();
          setCurrentUser(null);
          setSavedReports([]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  async function handleRecommend(contributorId = selectedContributor) {
    if (!contributorId) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await api.getMatches(contributorId);
      setMatchData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch matches');
    } finally {
      setLoading(false);
    }
  }

  async function handleEstimate() {
    setLoading(true);
    setError('');
    try {
      const response = await api.estimateDifficulty(difficultyText, 0.76);
      setDifficultyResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to estimate difficulty');
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulate(contributorId = selectedContributor) {
    if (!contributorId) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await api.simulateGrowth(contributorId);
      setGrowthResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to simulate contributor growth');
    } finally {
      setLoading(false);
    }
  }

  const selectedProfile = matchData?.contributor ?? contributors.find((item) => item.contributor_id === selectedContributor);

  const filteredMatches = useMemo(() => {
    const items = [...(matchData?.matches ?? [])];
    const query = taskQuery.trim().toLowerCase();

    const filtered = items.filter((item) => {
      const difficultyMatches = difficultyFilter === 'all' || difficultyLabel(item.difficulty).toLowerCase() === difficultyFilter;
      const queryMatches =
        !query ||
        item.task_id.toLowerCase().includes(query) ||
        item.required_skill.toLowerCase().includes(query) ||
        item.preview.toLowerCase().includes(query);

      return difficultyMatches && queryMatches;
    });

    return filtered.sort((left, right) => {
      if (sortBy === 'reward') return right.reward_usd - left.reward_usd;
      if (sortBy === 'difficulty') return right.difficulty - left.difficulty;
      return right.match_score - left.match_score;
    });
  }, [matchData, taskQuery, difficultyFilter, sortBy]);

  const chartMatches = filteredMatches.slice(0, 6).map((item) => ({
    id: item.task_id.slice(-4),
    score: Math.round(item.match_score * 100),
    reward: item.reward_usd,
    difficulty: Math.round(item.difficulty * 100),
  }));

  const timelineMetrics = {
    '7d': [
      { label: 'Mon', quality: 81, throughput: 68 },
      { label: 'Tue', quality: 83, throughput: 72 },
      { label: 'Wed', quality: 84, throughput: 75 },
      { label: 'Thu', quality: 86, throughput: 79 },
      { label: 'Fri', quality: 88, throughput: 82 },
      { label: 'Sat', quality: 85, throughput: 70 },
      { label: 'Sun', quality: 87, throughput: 78 },
    ],
    '30d': [
      { label: 'W1', quality: 78, throughput: 64 },
      { label: 'W2', quality: 82, throughput: 71 },
      { label: 'W3', quality: 85, throughput: 76 },
      { label: 'W4', quality: 88, throughput: 81 },
    ],
    '90d': [
      { label: 'M1', quality: 74, throughput: 59 },
      { label: 'M2', quality: 80, throughput: 68 },
      { label: 'M3', quality: 87, throughput: 79 },
    ],
  }[dateRange];

  const snapshotCards = [
    { title: 'Variant lift', value: abSummary?.estimated_lift.retention ?? '+5.1%', meta: 'Retention uplift' },
    { title: 'Median latency', value: matchData ? `${matchData.latency_ms} ms` : '34 ms', meta: 'Latest request' },
    { title: 'Quality trend', value: formatPercent(summary?.avg_quality_score), meta: 'Rolling average' },
  ];

  function exportJsonReport() {
    const payload = {
      exportedAt: new Date().toISOString(),
      summary,
      selectedContributor,
      matchData,
      growthResult,
      abSummary,
    };
    downloadFile('matching-report.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportCsvReport() {
    const rows = [
      ['task_id', 'required_skill', 'difficulty', 'reward_usd', 'eta_minutes', 'match_score'],
      ...filteredMatches.map((item) => [
        item.task_id,
        item.required_skill,
        item.difficulty.toString(),
        item.reward_usd.toString(),
        item.eta_minutes.toString(),
        item.match_score.toString(),
      ]),
    ];
    const csv = rows.map((row) => row.join(',')).join('\n');
    downloadFile('matching-report.csv', csv, 'text/csv;charset=utf-8');
  }

  async function handleAuthSubmit() {
    setLoading(true);
    setError('');
    setAuthNotice('');

    try {
      const response =
        authMode === 'login'
          ? await api.login(authForm.email, authForm.password)
          : await api.register(authForm.name, authForm.email, authForm.password);

      authStore.setToken(response.access_token);
      setCurrentUser(response.user);
      setAuthForm((current) => ({ ...current, password: '' }));
      setAuthNotice(authMode === 'login' ? 'Signed in successfully.' : 'Account created and signed in.');

      const reports = await api.getReports();
      setSavedReports(reports.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    authStore.clearToken();
    setCurrentUser(null);
    setSavedReports([]);
    setAuthNotice('Signed out.');
  }

  async function handleSaveCurrentReport() {
    if (!currentUser) {
      setAuthNotice('Sign in to save reports.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await api.saveReport(
        `${selectedContributor || 'global'} snapshot`,
        'Saved from the contributor optimization dashboard',
        'matching_snapshot',
        {
          summary,
          selectedContributor,
          matchData,
          growthResult,
          filters: { taskQuery, difficultyFilter, sortBy, dateRange },
        },
      );
      setSavedReports((current) => [response.report, ...current]);
      setAuthNotice(`Saved report: ${response.report.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save report');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteReport(reportId: string) {
    setLoading(true);
    setError('');
    try {
      await api.deleteReport(reportId);
      setSavedReports((current) => current.filter((item) => item.report_id !== reportId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete report');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <div className="bg-orb bg-orb-one" />
      <div className="bg-orb bg-orb-two" />

      <header className="panel hero hero-panel">
        <div className="hero-copy">
          <div className="top-utility-bar">
            <div className="pill-row">
              <span className="pill">Live matching engine</span>
              <span className="pill muted">Latency target &lt; 50ms</span>
              <span className="pill muted">Auto-refresh {autoRefresh ? 'On' : 'Off'}</span>
            </div>
            <div className="utility-actions">
              <label className="toggle-pill">
                <input type="checkbox" checked={autoRefresh} onChange={() => setAutoRefresh((current) => !current)} />
                Refresh every 30s
              </label>
              <button className="secondary" onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}>
                {theme === 'dark' ? 'Light mode' : 'Dark mode'}
              </button>
            </div>
          </div>

          <p className="eyebrow">Scale Contributor Optimization Platform</p>
          <h1>Intelligent Labeler-Task Matching Engine</h1>
          <p className="subtitle">
            Route the right contributor to the right task using skill fit, quality history, retention-aware
            prioritization, and ML-backed difficulty scoring.
          </p>
          <div className="hero-actions">
            <button onClick={() => void handleRecommend()}>{loading ? 'Refreshing…' : 'Refresh matching'}</button>
            <button className="secondary" onClick={() => void handleSimulate()}>
              Run retention sim
            </button>
            {currentUser && (
              <button className="secondary" onClick={() => void handleSaveCurrentReport()}>
                Save report
              </button>
            )}
            <button className="secondary" onClick={exportJsonReport}>
              Export JSON
            </button>
            <button className="secondary" onClick={exportCsvReport}>
              Export CSV
            </button>
          </div>
        </div>

        <div className="hero-side">
          <div className="hero-badge">{loading ? 'Syncing live data…' : 'Demo environment healthy'}</div>
          <div className="hero-highlight">
            <span>Active strategy</span>
            <strong>{matchData?.strategy ?? 'balanced'}</strong>
            <small>
              {matchData?.cache_hit ? 'Served from Redis cache' : 'Freshly ranked recommendations'}
            </small>
          </div>
          <div className="hero-highlight accent">
            <span>Realtime latency</span>
            <strong>{matchData ? `${matchData.latency_ms} ms` : `${summary?.estimated_p95_latency_ms ?? 34} ms`}</strong>
            <small>Measured on the latest recommendation request</small>
          </div>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}

      <section className="stats-grid">
        <article className="stat-card">
          <span>Contributors</span>
          <strong>{summary?.contributors_total.toLocaleString() ?? '—'}</strong>
          <small>Active labelers in the routing pool</small>
        </article>
        <article className="stat-card">
          <span>Open tasks</span>
          <strong>{summary?.tasks_total.toLocaleString() ?? '—'}</strong>
          <small>Ready for assignment across queues</small>
        </article>
        <article className="stat-card">
          <span>Quality health</span>
          <strong>{formatPercent(summary?.avg_quality_score)}</strong>
          <small>Average output quality across contributors</small>
        </article>
        <article className="stat-card">
          <span>Retention health</span>
          <strong>{formatPercent(summary?.retention_health)}</strong>
          <small>Likelihood the network stays engaged</small>
        </article>
      </section>

      <section className="auth-grid">
        <div className="panel">
          <div className="section-heading">
            <div>
              <h2>Authentication</h2>
              <p>Sign in to save reports and keep experiment snapshots tied to your workspace.</p>
            </div>
            {currentUser && <span className="chip">Signed in</span>}
          </div>

          {currentUser ? (
            <div className="saved-report-card">
              <div className="user-summary">
                <div>
                  <span className="user-label">Current user</span>
                  <strong>{currentUser.name}</strong>
                  <small>{currentUser.email}</small>
                </div>
                <button className="secondary" onClick={handleLogout}>
                  Sign out
                </button>
              </div>
              <div className="action-row">
                <button onClick={() => void handleSaveCurrentReport()}>Save current dashboard report</button>
              </div>
            </div>
          ) : (
            <div className="auth-form-grid">
              <div className="pill-row">
                <button className={`secondary ${authMode === 'login' ? 'active' : ''}`} onClick={() => setAuthMode('login')}>
                  Login
                </button>
                <button className={`secondary ${authMode === 'register' ? 'active' : ''}`} onClick={() => setAuthMode('register')}>
                  Register
                </button>
              </div>
              {authMode === 'register' && (
                <input
                  aria-label="Name"
                  placeholder="Full name"
                  value={authForm.name}
                  onChange={(event) => setAuthForm((current) => ({ ...current, name: event.target.value }))}
                />
              )}
              <input
                aria-label="Email"
                type="email"
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(event) => setAuthForm((current) => ({ ...current, email: event.target.value }))}
              />
              <input
                aria-label="Password"
                type="password"
                placeholder="Password"
                value={authForm.password}
                onChange={(event) => setAuthForm((current) => ({ ...current, password: event.target.value }))}
              />
              <div className="action-row">
                <button onClick={() => void handleAuthSubmit()}>
                  {authMode === 'login' ? 'Sign in' : 'Create account'}
                </button>
              </div>
            </div>
          )}

          {authNotice && <div className="inline-note">{authNotice}</div>}
        </div>

        <aside className="panel">
          <div className="section-heading">
            <div>
              <h2>Saved reports</h2>
              <p>Persist snapshots of matching performance for later review.</p>
            </div>
            <span className="chip subtle">{savedReports.length} saved</span>
          </div>

          {currentUser ? (
            <div className="saved-report-list">
              {savedReports.length > 0 ? (
                savedReports.slice(0, 5).map((report) => (
                  <div key={report.report_id} className="saved-report-card">
                    <div className="saved-report-header">
                      <div>
                        <strong>{report.name}</strong>
                        <small>{new Date(report.created_at * 1000).toLocaleString()}</small>
                      </div>
                      <button className="secondary" onClick={() => void handleDeleteReport(report.report_id)}>
                        Delete
                      </button>
                    </div>
                    <p>{report.description || 'Saved matching report snapshot'}</p>
                  </div>
                ))
              ) : (
                <div className="result-card muted-card">No saved reports yet. Sign in and save the current dashboard snapshot.</div>
              )}
            </div>
          ) : (
            <div className="result-card muted-card">Authenticate to unlock saved report history.</div>
          )}
        </aside>
      </section>

      <section className="insight-grid">
        <div className="panel chart-panel">
          <div className="section-heading">
            <div>
              <h2>Recommendation score spread</h2>
              <p>Live bar chart of the strongest assignments after filtering and sorting.</p>
            </div>
            <span className="chip subtle">{filteredMatches.length} visible</span>
          </div>

          <div className="chart-frame">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartMatches}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="id" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" />
                <Tooltip />
                <Legend />
                <Bar dataKey="score" fill="#38bdf8" radius={[8, 8, 0, 0]} name="Match score" />
                <Bar dataKey="reward" fill="#8b5cf6" radius={[8, 8, 0, 0]} name="Reward" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel chart-panel">
          <div className="section-heading">
            <div>
              <h2>Performance trendline</h2>
              <p>Quality and throughput trends across the selected reporting window.</p>
            </div>
            <div className="range-switcher">
              <button className={`secondary ${dateRange === '7d' ? 'active' : ''}`} onClick={() => setDateRange('7d')}>
                7D
              </button>
              <button className={`secondary ${dateRange === '30d' ? 'active' : ''}`} onClick={() => setDateRange('30d')}>
                30D
              </button>
              <button className={`secondary ${dateRange === '90d' ? 'active' : ''}`} onClick={() => setDateRange('90d')}>
                90D
              </button>
            </div>
          </div>

          <div className="chart-frame">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineMetrics}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="label" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="quality" stroke="#38bdf8" strokeWidth={3} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="throughput" stroke="#22c55e" strokeWidth={3} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="snapshot-list">
            {snapshotCards.map((item) => (
              <div key={item.title} className="snapshot-card">
                <span>{item.title}</span>
                <strong>{item.value}</strong>
                <small>{item.meta}</small>
              </div>
            ))}
          </div>
        </div>

        <aside className="panel health-panel">
          <div className="section-heading">
            <div>
              <h2>Platform pulse</h2>
              <p>Quick operational view of the routing engine.</p>
            </div>
          </div>

          <div className="metric-block">
            <label>Queue coverage</label>
            <div className="meter">
              <div className="meter-fill score-80" />
            </div>
            <small>{summary?.open_queue.toLocaleString() ?? '—'} items across all active queues</small>
          </div>

          <div className="metric-block">
            <label>Quality confidence</label>
            <div className="meter">
              <div className={`meter-fill success ${scoreClass(summary?.avg_quality_score)}`} />
            </div>
            <small>{formatPercent(summary?.avg_quality_score)} average historical performance</small>
          </div>

          <div className="metric-block">
            <label>Retention stability</label>
            <div className="meter">
              <div className={`meter-fill purple ${scoreClass(summary?.retention_health)}`} />
            </div>
            <small>{formatPercent(summary?.retention_health)} contributor retention outlook</small>
          </div>
        </aside>
      </section>

      <section className="layout-grid">
        <div className="panel control-panel">
          <div className="section-heading">
            <div>
              <h2>Contributor spotlight</h2>
              <p>Inspect the current labeler and trigger new recommendations instantly.</p>
            </div>
            <span className="chip">Arm {matchData?.experiment_arm ?? 'A'}</span>
          </div>

          <div className="control-row stacked-mobile">
            <select
              aria-label="Select contributor"
              value={selectedContributor}
              onChange={(event) => setSelectedContributor(event.target.value)}
            >
              {contributors.map((contributor) => (
                <option key={contributor.contributor_id} value={contributor.contributor_id}>
                  {contributor.contributor_id} — {contributor.primary_skill} ({contributor.region})
                </option>
              ))}
            </select>
            <button onClick={() => void handleRecommend()}>Re-rank</button>
          </div>

          <div className="spotlight-grid">
            <div className="spotlight-card">
              <span>Primary skill</span>
              <strong>{selectedProfile?.primary_skill ?? '—'}</strong>
            </div>
            <div className="spotlight-card">
              <span>Region</span>
              <strong>{selectedProfile?.region ?? '—'}</strong>
            </div>
            <div className="spotlight-card">
              <span>Throughput</span>
              <strong>{selectedProfile ? `${selectedProfile.throughput_per_hour}/hr` : '—'}</strong>
            </div>
            <div className="spotlight-card">
              <span>Retention risk</span>
              <strong>{formatPercent(selectedProfile?.retention_risk)}</strong>
            </div>
          </div>
        </div>

        <aside className="panel side-panel">
          <div className="section-heading">
            <div>
              <h2>A/B experiment snapshot</h2>
              <p>Control vs. retention-aware routing performance.</p>
            </div>
          </div>

          <div className="experiment-card">
            <span>Control · {abSummary?.control.arm ?? 'A'}</span>
            <strong>{abSummary?.control.strategy ?? 'balanced'}</strong>
            <small>Acceptance: {formatPercent(abSummary?.control.avg_acceptance_rate)}</small>
            <small>Quality lift: {abSummary?.control.avg_quality_lift ?? '—'}</small>
          </div>

          <div className="experiment-card accent">
            <span>Variant · {abSummary?.variant.arm ?? 'B'}</span>
            <strong>{abSummary?.variant.strategy ?? 'retention'}</strong>
            <small>Acceptance: {formatPercent(abSummary?.variant.avg_acceptance_rate)}</small>
            <small>Quality lift: {abSummary?.variant.avg_quality_lift ?? '—'}</small>
          </div>

          <ul className="detail-list clean">
            <li>Retention lift: <strong>{abSummary?.estimated_lift.retention ?? '—'}</strong></li>
            <li>Quality lift: <strong>{abSummary?.estimated_lift.quality ?? '—'}</strong></li>
            <li>Throughput lift: <strong>{abSummary?.estimated_lift.throughput ?? '—'}</strong></li>
          </ul>
        </aside>
      </section>

      <section className="content-grid">
        <div className="panel">
          <div className="section-heading">
            <div>
              <h2>Task explorer</h2>
              <p>Search, filter, and sort recommendations before assignment.</p>
            </div>
            <span className="chip subtle">{filteredMatches.length} shown</span>
          </div>

          <div className="filter-row">
            <input
              aria-label="Search recommended tasks"
              placeholder="Search by task ID, skill, or preview text"
              value={taskQuery}
              onChange={(event) => setTaskQuery(event.target.value)}
            />
            <select
              aria-label="Filter tasks by difficulty"
              value={difficultyFilter}
              onChange={(event) => setDifficultyFilter(event.target.value as DifficultyFilter)}
            >
              <option value="all">All difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <select aria-label="Sort tasks" value={sortBy} onChange={(event) => setSortBy(event.target.value as SortMode)}>
              <option value="score">Sort by score</option>
              <option value="reward">Sort by reward</option>
              <option value="difficulty">Sort by difficulty</option>
            </select>
          </div>

          <div className="match-list">
            {filteredMatches.map((item) => (
              <article className="match-card" key={item.task_id}>
                <div className="match-topline">
                  <div>
                    <h3>{item.task_id}</h3>
                    <p>{item.preview}</p>
                  </div>
                  <span className={`difficulty-pill ${difficultyLabel(item.difficulty).toLowerCase()}`}>
                    {difficultyLabel(item.difficulty)}
                  </span>
                </div>

                <div className="tag-row">
                  <span className="tag">{item.required_skill}</span>
                  <span className="tag">${item.reward_usd}</span>
                  <span className="tag">{item.eta_minutes} min ETA</span>
                </div>

                <div className="score-row">
                  <div>
                    <span>Match score</span>
                    <strong>{formatPercent(item.match_score)}</strong>
                  </div>
                  <div>
                    <span>Skill fit</span>
                    <strong>{formatPercent(item.alignment?.skill_fit)}</strong>
                  </div>
                  <div>
                    <span>Difficulty fit</span>
                    <strong>{formatPercent(item.alignment?.difficulty_fit)}</strong>
                  </div>
                </div>

                <div className="meter compact">
                  <div className={`meter-fill ${scoreClass(item.match_score)}`} />
                </div>
              </article>
            ))}
          </div>
        </div>

        <aside className="panel side-panel">
          <div className="section-heading">
            <div>
              <h2>Routing guidance</h2>
              <p>Keep matching quality and contributor growth visible together.</p>
            </div>
          </div>

          <div className="result-card emphasis">
            <div className="score-row">
              <div>
                <span>Selected quality</span>
                <strong>{formatPercent(selectedProfile?.quality_score)}</strong>
              </div>
              <div>
                <span>Preferred difficulty</span>
                <strong>{formatPercent(selectedProfile?.preferred_difficulty)}</strong>
              </div>
            </div>
          </div>

          {growthResult ? (
            <div className="result-card emphasis">
              <div className="score-row">
                <div>
                  <span>Retention probability</span>
                  <strong>{formatPercent(growthResult.predicted_retention_probability)}</strong>
                </div>
                <div>
                  <span>Burnout risk</span>
                  <strong>{formatPercent(growthResult.burnout_risk)}</strong>
                </div>
                <div>
                  <span>Weekly capacity</span>
                  <strong>{growthResult.projected_weekly_tasks}</strong>
                </div>
              </div>
              <p>
                <strong>Recommended mode:</strong> {growthResult.recommended_assignment_mode}
              </p>
            </div>
          ) : (
            <div className="result-card muted-card">Run the simulator to preview retention-aware routing guidance.</div>
          )}
        </aside>
      </section>

      <section className="analysis-grid">
        <div className="panel">
          <div className="section-heading">
            <div>
              <h2>ML difficulty estimator</h2>
              <p>Evaluate text complexity and nuanced task signals before routing.</p>
            </div>
          </div>

          <textarea
            aria-label="Task text for difficulty estimation"
            placeholder="Paste task instructions to estimate difficulty"
            value={difficultyText}
            onChange={(event) => setDifficultyText(event.target.value)}
            rows={5}
          />
          <div className="action-row">
            <button onClick={() => void handleEstimate()}>Estimate difficulty</button>
          </div>

          {difficultyResult && (
            <div className="result-card emphasis">
              <div className="score-row">
                <div>
                  <span>Difficulty score</span>
                  <strong>{formatPercent(difficultyResult.difficulty_score)}</strong>
                </div>
                <div>
                  <span>Difficulty band</span>
                  <strong>{difficultyResult.difficulty_band}</strong>
                </div>
                <div>
                  <span>Model path</span>
                  <strong>{difficultyResult.embedding_backend}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="section-heading">
            <div>
              <h2>Contributor growth simulator</h2>
              <p>Predict the assignment mode that best supports retention and velocity.</p>
            </div>
          </div>

          <div className="action-row">
            <button onClick={() => void handleSimulate()}>Run simulation</button>
          </div>

          <div className="result-card muted-card">
            Auto-refresh is <strong>{autoRefresh ? 'enabled' : 'disabled'}</strong> and updates the dashboard every{' '}
            <strong>30 seconds</strong> when active.
          </div>
        </div>
      </section>
    </div>
  );
}

export default App;
