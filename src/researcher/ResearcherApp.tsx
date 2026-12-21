import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { QUESTIONS } from '../config/questions';
import { CONTENT_IS_PLACEHOLDER, SURVEY_VERSION } from '../config/survey.config';
import { BACKEND_CONFIG_ERROR, supabase } from '../lib/supabase';
import type { ParticipantRow, ResponseRow } from '../lib/types';
import { csvTemplate, jsonTemplate, parseAiCsv, parseAiJson, type ParseResult } from './aiImport';
import {
  download,
  joinResponses,
  PER_QUESTION_COLUMNS,
  PER_SLOT_COLUMNS,
  perQuestionRows,
  perSlotRows,
  toCsv,
  toJsonExport,
} from './exporters';

type AuthState = 'loading' | 'signed_out' | 'not_researcher' | 'researcher';

export function ResearcherApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [auth, setAuth] = useState<AuthState>('loading');

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase) return;
    if (!session) {
      setAuth('signed_out');
      return;
    }
    supabase.rpc('is_researcher').then(({ data, error }) => setAuth(!error && data === true ? 'researcher' : 'not_researcher'));
  }, [session]);

  if (!supabase) return <div className="r-page"><div className="error-box">{BACKEND_CONFIG_ERROR}</div></div>;
  if (auth === 'loading') return <div className="r-page">Loading…</div>;
  if (auth === 'signed_out') return <Login />;
  if (auth === 'not_researcher')
    return (
      <div className="r-page narrow">
        <div className="error-box">This account is not authorised as a researcher. Ask the project owner to add your user ID to the researchers table.</div>
        <p className="hint">User ID: {session?.user.id}</p>
        <button className="btn" onClick={() => supabase!.auth.signOut()}>Sign out</button>
      </div>
    );
  return <Dashboard email={session?.user.email ?? ''} />;
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="r-page narrow">
      <h1>Researcher dashboard</h1>
      <form
        className="card form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { error } = await supabase!.auth.signInWithPassword({ email, password });
          if (error) setError(error.message);
          setBusy(false);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor="email">Email</label>
          <input id="email" className="text-input full" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="password">Password</label>
          <input id="password" className="text-input full" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <div className="error-box" role="alert">{error}</div>}
        <div className="actions end">
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
    </div>
  );
}

/** Fetches every row of a table in pages (Supabase returns at most 1000 rows per request). */
async function fetchAll<T>(table: string, order: string): Promise<T[]> {
  const page = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase!.from(table).select('*').order(order).range(from, from + page - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data as T[]));
    if (!data || data.length < page) return out;
  }
}

interface Filters {
  participant: string;
  question: string;
  gender: string;
  ageMin: string;
  ageMax: string;
  source: string;
}
const EMPTY_FILTERS: Filters = { participant: '', question: '', gender: '', ageMin: '', ageMax: '', source: '' };

type Tab = 'responses' | 'participants' | 'incomplete' | 'import';

function Dashboard({ email }: { email: string }) {
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [responses, setResponses] = useState<ResponseRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('responses');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');
  const [limit, setLimit] = useState(200);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [p, r] = await Promise.all([
        fetchAll<ParticipantRow>('participants', 'participant_id'),
        fetchAll<ResponseRow>('responses', 'participant_id'),
      ]);
      setParticipants(p);
      setResponses(r);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const completed = participants.filter((p) => p.status === 'completed');
  const incomplete = participants.filter((p) => p.status !== 'completed');

  const filteredParticipants = useMemo(() => {
    const f = filters;
    const min = f.ageMin === '' ? null : Number(f.ageMin);
    const max = f.ageMax === '' ? null : Number(f.ageMax);
    return participants.filter(
      (p) =>
        (!f.participant || p.participant_id.toLowerCase().includes(f.participant.trim().toLowerCase()) ||
          (p.ai_run_id ?? '').toLowerCase().includes(f.participant.trim().toLowerCase())) &&
        (!f.gender || p.gender === f.gender) &&
        (!f.source || p.source === f.source) &&
        (min === null || (p.age !== null && p.age >= min)) &&
        (max === null || (p.age !== null && p.age <= max)),
    );
  }, [participants, filters]);

  const filteredCompleted = filteredParticipants.filter((p) => p.status === 'completed');
  const filteredResponses = useMemo(() => {
    const ids = new Set(filteredCompleted.map((p) => p.participant_id));
    return responses.filter((r) => ids.has(r.participant_id) && (!filters.question || r.question_id === filters.question));
  }, [responses, filteredCompleted, filters.question]);
  const joined = useMemo(() => joinResponses(filteredCompleted, filteredResponses), [filteredCompleted, filteredResponses]);

  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const suffix = () => (filters.source ? `_${filters.source}` : '_all');
  const exportMeta = () => ({ survey_version_current: SURVEY_VERSION, filters, emotion_values: ['positive', 'negative'] });

  const del = async (p: ParticipantRow) => {
    if (!window.confirm(`Delete participant ${p.participant_id} and all their responses? This cannot be undone.`)) return;
    const { error } = await supabase!.rpc('delete_participant', { p_participant_id: p.participant_id });
    if (error) window.alert(error.message);
    else void load();
  };

  return (
    <div className="r-page">
      <header className="r-header">
        <h1>Researcher dashboard</h1>
        <div className="r-header-actions">
          <span className="hint">{email}</span>
          <button className="btn small" onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
          <button className="btn small" onClick={() => supabase!.auth.signOut()}>Sign out</button>
        </div>
      </header>
      {CONTENT_IS_PLACEHOLDER && (
        <div className="dev-banner">Survey content is still the development placeholder (CONTENT_IS_PLACEHOLDER = true). Replace it before collecting real data.</div>
      )}
      {loadError && <div className="error-box" role="alert">Could not load data: {loadError}</div>}

      <section className="stats">
        <Stat label="Completed (human)" value={completed.filter((p) => p.source === 'human').length} testId="stat-human" />
        <Stat label="Completed (AI runs)" value={completed.filter((p) => p.source === 'ai').length} testId="stat-ai" />
        <Stat label="Incomplete sessions" value={incomplete.length} testId="stat-incomplete" />
        <Stat label="Question responses" value={responses.length} />
      </section>

      <nav className="tabs" role="tablist">
        {(
          [
            ['responses', 'Responses'],
            ['participants', 'Participants'],
            ['incomplete', `Incomplete (${incomplete.length})`],
            ['import', 'Import AI responses'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={'tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {(tab === 'responses' || tab === 'participants') && (
        <section className="filters card">
          <label>Participant / AI run ID<input className="text-input" value={filters.participant} onChange={(e) => setFilters({ ...filters, participant: e.target.value })} placeholder="contains…" /></label>
          {tab === 'responses' && (
            <label>Question
              <select className="text-input" value={filters.question} onChange={(e) => setFilters({ ...filters, question: e.target.value })}>
                <option value="">All</option>
                {QUESTIONS.map((q) => <option key={q.id} value={q.id}>{q.id}</option>)}
              </select>
            </label>
          )}
          <label>Source
            <select className="text-input" value={filters.source} onChange={(e) => setFilters({ ...filters, source: e.target.value })} data-testid="filter-source">
              <option value="">Human + AI</option>
              <option value="human">Human only</option>
              <option value="ai">AI only</option>
            </select>
          </label>
          <label>Gender
            <select className="text-input" value={filters.gender} onChange={(e) => setFilters({ ...filters, gender: e.target.value })}>
              <option value="">All</option>
              <option value="female">female</option>
              <option value="male">male</option>
              <option value="other">other</option>
              <option value="prefer_not_to_say">prefer_not_to_say</option>
            </select>
          </label>
          <label>Age from<input className="text-input short" type="number" value={filters.ageMin} onChange={(e) => setFilters({ ...filters, ageMin: e.target.value })} /></label>
          <label>to<input className="text-input short" type="number" value={filters.ageMax} onChange={(e) => setFilters({ ...filters, ageMax: e.target.value })} /></label>
          <button className="btn small" onClick={() => setFilters(EMPTY_FILTERS)}>Clear</button>
        </section>
      )}

      {tab === 'responses' && (
        <>
          <section className="export card">
            <div>
              <strong>Export</strong> <span className="hint">— uses the filters above ({filteredCompleted.length} completed participants, {joined.length} question rows). Only completed surveys are exported.</span>
            </div>
            <div className="export-row">
              <label>CSV separator
                <select className="text-input" value={delimiter} onChange={(e) => setDelimiter(e.target.value as ',' | ';')}>
                  <option value=",">Comma (,)</option>
                  <option value=";">Semicolon (;) — Excel with Russian/European regional settings</option>
                </select>
              </label>
              <button className="btn small" data-testid="export-csv-question" onClick={() => download(`responses_per_question${suffix()}_${stamp()}.csv`, toCsv(perQuestionRows(joined), PER_QUESTION_COLUMNS, delimiter), 'text/csv')}>CSV: one row per question</button>
              <button className="btn small" data-testid="export-csv-slot" onClick={() => download(`responses_per_slot${suffix()}_${stamp()}.csv`, toCsv(perSlotRows(joined), PER_SLOT_COLUMNS, delimiter), 'text/csv')}>CSV: one row per emoji slot</button>
              <button className="btn small" data-testid="export-json" onClick={() => download(`responses${suffix()}_${stamp()}.json`, toJsonExport(filteredCompleted, filteredResponses, exportMeta()), 'application/json')}>JSON</button>
            </div>
          </section>

          <div className="table-wrap">
            <table className="r-table" data-testid="responses-table">
              <thead>
                <tr>
                  <th>Participant</th><th>Source</th><th>Gender</th><th>Age</th><th>Q</th><th>#</th>
                  <th>Completed text</th><th>Emoji 1</th><th>Emotion 1</th><th>Emoji 2</th><th>Emotion 2</th><th>Time (s)</th>
                </tr>
              </thead>
              <tbody>
                {joined.slice(0, limit).map(({ p, r }) => (
                  <tr key={r.participant_id + r.question_id}>
                    <td className="mono" title={p.participant_id}>{p.source === 'ai' ? p.ai_run_id : p.participant_id.slice(0, 8)}</td>
                    <td><span className={'badge ' + p.source}>{p.source === 'ai' ? `AI · ${p.ai_model_version ?? ''}` : 'human'}</span></td>
                    <td>{p.gender ?? '—'}</td>
                    <td>{p.age ?? '—'}</td>
                    <td>{r.question_id}</td>
                    <td>{r.presentation_order}</td>
                    <td className="text-cell">{r.completed_text}</td>
                    <td className="emoji-cell">{r.emoji_1}</td>
                    <td>{r.emotion_1}</td>
                    <td className="emoji-cell">{r.emoji_2 ?? ''}</td>
                    <td>{r.emotion_2 ?? ''}</td>
                    <td>{r.time_spent_seconds ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {joined.length === 0 && <p className="hint pad">No responses match the filters.</p>}
            {joined.length > limit && <button className="btn small" onClick={() => setLimit(limit + 500)}>Show more ({joined.length - limit} more)</button>}
          </div>
        </>
      )}

      {tab === 'participants' && <ParticipantTable rows={filteredParticipants} onDelete={del} />}
      {tab === 'incomplete' && (
        <>
          <p className="hint">Sessions where the participant gave consent but did not finish. They contain demographics only and are never included in exports of completed surveys.</p>
          <ParticipantTable rows={incomplete} onDelete={del} />
          {incomplete.length > 0 && (
            <button className="btn small" onClick={() => download(`incomplete_sessions_${stamp()}.csv`, toCsv(incomplete as never, ['participant_id', 'survey_version', 'gender', 'age', 'started_at'], delimiter), 'text/csv')}>
              Export incomplete sessions (CSV)
            </button>
          )}
        </>
      )}
      {tab === 'import' && <AiImport onImported={load} existing={participants} />}
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: number; testId?: string }) {
  return (
    <div className="stat card">
      <div className="stat-value" data-testid={testId}>{value}</div>
      <div className="hint">{label}</div>
    </div>
  );
}

function ParticipantTable({ rows, onDelete }: { rows: ParticipantRow[]; onDelete: (p: ParticipantRow) => void }) {
  return (
    <div className="table-wrap">
      <table className="r-table" data-testid="participants-table">
        <thead>
          <tr>
            <th>Participant ID</th><th>Source</th><th>Status</th><th>Gender</th><th>Age</th><th>Version</th><th>Started</th><th>Completed</th>
            <th>AI run</th><th>Model</th><th>Generated</th><th>Prompt</th><th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.participant_id}>
              <td className="mono">{p.participant_id}</td>
              <td><span className={'badge ' + p.source}>{p.source}</span></td>
              <td>{p.status}</td>
              <td>{p.gender ?? '—'}</td>
              <td>{p.age ?? '—'}</td>
              <td>{p.survey_version}</td>
              <td>{fmt(p.started_at)}</td>
              <td>{fmt(p.completed_at)}</td>
              <td>{p.ai_run_id ?? ''}</td>
              <td>{p.ai_model_name ? `${p.ai_model_name} ${p.ai_model_version}` : ''}</td>
              <td>{p.ai_generation_date ?? ''}</td>
              <td>{p.ai_prompt_version ?? ''}</td>
              <td><button className="btn small danger-text" onClick={() => onDelete(p)}>Delete</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="hint pad">No participants.</p>}
    </div>
  );
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

function AiImport({ onImported, existing }: { onImported: () => void; existing: ParticipantRow[] }) {
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const already = result?.payload?.runs.filter((r) =>
    existing.some((p) => p.source === 'ai' && p.ai_run_id === r.ai_run_id && p.survey_version === result.payload!.survey_version),
  );

  return (
    <section className="card import">
      <h2>Import AI responses</h2>
      <p className="hint">
        Upload the ChatGPT answers as JSON or CSV. Each run needs: ai_run_id, model_name, model_version, generation_date (YYYY-MM-DD),
        prompt_version, and an answer for every question using the same 20 emojis and the values <code>positive</code>/<code>negative</code>.
        The file is validated here and again by the database; nothing is generated automatically.
      </p>
      <div className="export-row">
        <button className="btn small" onClick={() => download('ai_import_template.json', jsonTemplate(), 'application/json')}>Download JSON template</button>
        <button className="btn small" onClick={() => download('ai_import_template.csv', csvTemplate(), 'text/csv')}>Download CSV template</button>
      </div>
      <input
        type="file"
        accept=".json,.csv,application/json,text/csv"
        data-testid="ai-file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          setStatus(null);
          if (!f) return;
          setFileName(f.name);
          const text = await f.text();
          setResult(f.name.toLowerCase().endsWith('.csv') ? parseAiCsv(text) : parseAiJson(text));
        }}
      />
      {result && (
        <div className="import-result" data-testid="ai-preview">
          <p><strong>{fileName}</strong>: {result.payload ? `${result.payload.runs.length} run(s), ${result.payload.runs.reduce((n, r) => n + r.answers.length, 0)} answers — ready to import.` : 'cannot be imported.'}</p>
          {result.errors.length > 0 && <ul className="error-text">{result.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>}
          {result.errors.length > 50 && <p className="error-text">…and {result.errors.length - 50} more errors.</p>}
          {result.warnings.length > 0 && <ul className="hint">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          {already && already.length > 0 && <p className="error-text">Already imported: {already.map((r) => r.ai_run_id).join(', ')}. Delete those runs first or use new run IDs.</p>}
          {result.payload && (
            <table className="r-table">
              <thead><tr><th>Run</th><th>Model</th><th>Version</th><th>Date</th><th>Prompt</th><th>Answers</th></tr></thead>
              <tbody>{result.payload.runs.map((r) => <tr key={r.ai_run_id}><td>{r.ai_run_id}</td><td>{r.model_name}</td><td>{r.model_version}</td><td>{r.generation_date}</td><td>{r.prompt_version}</td><td>{r.answers.length}</td></tr>)}</tbody>
            </table>
          )}
          <button
            className="btn primary"
            data-testid="ai-import"
            disabled={!result.payload || busy || (already?.length ?? 0) > 0}
            onClick={async () => {
              setBusy(true);
              const { data, error } = await supabase!.rpc('import_ai_responses', { p_payload: result.payload });
              setBusy(false);
              if (error) setStatus({ ok: false, msg: error.message });
              else {
                setStatus({ ok: true, msg: `Imported ${data.participant_ids.length} AI run(s).` });
                setResult(null);
                onImported();
              }
            }}
          >
            {busy ? 'Importing…' : 'Import into database'}
          </button>
        </div>
      )}
      {status && <div className={status.ok ? 'ok-box' : 'error-box'} role="status" data-testid="ai-status">{status.msg}</div>}
    </section>
  );
}
