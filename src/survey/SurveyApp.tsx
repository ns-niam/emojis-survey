import { useCallback, useEffect, useRef, useState } from 'react';
import { AGE_MAX, AGE_MIN, CONTENT_IS_PLACEHOLDER } from '../config/survey.config';
import { validateConfig } from '../config/validateConfig';
import { BACKEND_CONFIG_ERROR, supabase } from '../lib/supabase';
import type { Gender } from '../lib/types';
import { QuestionScreen } from './QuestionScreen';
import {
  buildAnswers,
  isDoneInThisTab,
  isQuestionComplete,
  loadDraft,
  markDone,
  newState,
  parseAge,
  questionById,
  saveDraft,
  type SurveyState,
} from './state';

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: 'Женский' },
  { value: 'male', label: 'Мужской' },
  { value: 'other', label: 'Другое' },
  { value: 'prefer_not_to_say', label: 'Предпочитаю не указывать' },
];

export function SurveyApp() {
  const [state, setState] = useState<SurveyState>(() =>
    isDoneInThisTab() ? { ...newState(), screen: 'done' } : loadDraft() ?? newState(),
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const configErrors = validateConfig();

  // Persist a local backup of the draft after each change (refresh recovery only).
  useEffect(() => {
    if (state.screen !== 'done') saveDraft(state);
  }, [state]);

  // ---- Time spent per question (only while the tab is visible) ----
  const enteredAt = useRef<number | null>(null);
  const currentQid = state.screen === 'question' ? state.questionOrder[state.qIndex] : null;

  const stateRef = useRef(state);
  stateRef.current = state;

  /** Seconds since the question was entered (or last flushed); restarts the clock. */
  const takeElapsed = useCallback((): number => {
    if (enteredAt.current === null) return 0;
    const now = performance.now();
    const elapsed = (now - enteredAt.current) / 1000;
    enteredAt.current = now;
    return elapsed;
  }, []);

  const flushTime = useCallback(() => {
    if (!currentQid) return;
    const elapsed = takeElapsed();
    if (elapsed <= 0) return;
    setState((s) => ({ ...s, timeSpent: { ...s.timeSpent, [currentQid]: (s.timeSpent[currentQid] ?? 0) + elapsed } }));
  }, [currentQid, takeElapsed]);

  useEffect(() => {
    if (!currentQid) return;
    enteredAt.current = document.visibilityState === 'visible' ? performance.now() : null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        flushTime();
        enteredAt.current = null;
      } else {
        enteredAt.current = performance.now();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      flushTime();
      enteredAt.current = null;
    };
  }, [currentQid, flushTime]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [state.screen, state.qIndex]);

  if (!supabase) return <Blocking message={BACKEND_CONFIG_ERROR} />;
  if (configErrors.length) return <Blocking message={'Survey configuration error: ' + configErrors.join(' ')} />;

  const banner = CONTENT_IS_PLACEHOLDER && state.screen !== 'done' && (
    <div className="dev-banner">Тестовая версия: тексты и набор эмодзи будут заменены.</div>
  );

  // ---------------------------------------------------------------------------
  if (state.screen === 'demographics') {
    const age = parseAge(state.age, AGE_MIN, AGE_MAX);
    const canContinue = !!state.gender && age !== null && state.consent;
    const onContinue = () => {
      if (!canContinue) return;
      const startedAt = state.startedAt ?? new Date().toISOString();
      setState((s) => ({ ...s, startedAt, screen: 'instructions' }));
      // Best effort: registers the session so incomplete participations are visible to researchers.
      // The final submission does not depend on it.
      supabase!
        .rpc('start_session', {
          p_participant_id: state.participantId,
          p_survey_version: state.surveyVersion,
          p_gender: state.gender,
          p_age: age,
          p_consent: true,
        })
        .then(({ error }) => error && console.warn('start_session failed', error.message));
    };
    return (
      <main className="page narrow">
        {banner}
        <h1>Опрос о повседневной коммуникации</h1>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            onContinue();
          }}
        >
          <fieldset className="field">
            <legend>Пол</legend>
            {GENDERS.map((g) => (
              <label key={g.value} className="radio">
                <input
                  type="radio"
                  name="gender"
                  value={g.value}
                  checked={state.gender === g.value}
                  onChange={() => setState((s) => ({ ...s, gender: g.value }))}
                />
                <span>{g.label}</span>
              </label>
            ))}
          </fieldset>

          <div className="field">
            <label htmlFor="age" className="field-label">
              Возраст
            </label>
            <input
              id="age"
              className="text-input age-input"
              type="number"
              inputMode="numeric"
              min={AGE_MIN}
              max={AGE_MAX}
              step={1}
              value={state.age}
              onChange={(e) => setState((s) => ({ ...s, age: e.target.value }))}
              aria-describedby="age-hint"
            />
            {state.age !== '' && age === null && (
              <p id="age-hint" className="hint error-text">
                Укажите возраст числом от {AGE_MIN} до {AGE_MAX}.
              </p>
            )}
          </div>

          <div className="consent">
            <p>
              Участие в опросе добровольное. Вы можете прекратить его в любой момент. Мы не собираем имена, адреса
              электронной почты, номера телефонов и другие данные, позволяющие установить вашу личность. Ответы будут
              использованы в анонимном виде исключительно для академического исследования.
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={state.consent}
                onChange={(e) => setState((s) => ({ ...s, consent: e.target.checked }))}
              />
              <span>Я ознакомился(-ась) с информацией и даю согласие на участие в исследовании</span>
            </label>
          </div>

          <div className="actions end">
            <button type="submit" className="btn primary" disabled={!canContinue}>
              Продолжить
            </button>
          </div>
        </form>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  if (state.screen === 'instructions') {
    return (
      <main className="page narrow">
        {banner}
        <div className="card">
          <p className="instructions">
            Дополните каждый текст эмодзи, которые вы бы использовали в реальной переписке. Для каждого выбранного эмодзи
            укажите, какой смысл вы в него вкладываете: позитивный или негативный.
          </p>
          <div className="actions end">
            <button type="button" className="btn primary" onClick={() => setState((s) => ({ ...s, screen: 'question', qIndex: 0 }))}>
              Начать опрос
            </button>
          </div>
        </div>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  if (state.screen === 'question') {
    const qid = state.questionOrder[state.qIndex];
    const q = questionById.get(qid)!;
    const slots = state.answers[qid];
    const complete = isQuestionComplete(slots, q);
    const isLast = state.qIndex === state.questionOrder.length - 1;

    const goBack = () => {
      if (submitting) return;
      setSubmitError(null);
      setState((s) => (s.qIndex === 0 ? { ...s, screen: 'instructions' } : { ...s, qIndex: s.qIndex - 1 }));
    };

    const submit = async () => {
      if (submittingRef.current) return; // guards against double clicks
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      try {
        // Latest state, including the time spent on this question so far.
        const base = stateRef.current;
        const latest: SurveyState = {
          ...base,
          timeSpent: { ...base.timeSpent, [qid]: (base.timeSpent[qid] ?? 0) + takeElapsed() },
        };
        setState(latest);
        const missing = latest.questionOrder.findIndex((id) => !isQuestionComplete(latest.answers[id], questionById.get(id)!));
        if (missing !== -1) {
          setState((s) => ({ ...s, qIndex: missing }));
          throw new Error('Есть вопросы без ответа. Пожалуйста, заполните все поля.');
        }
        const { data, error } = await supabase!.rpc('submit_survey', {
          p_participant_id: latest.participantId,
          p_survey_version: latest.surveyVersion,
          p_gender: latest.gender,
          p_age: parseAge(latest.age, AGE_MIN, AGE_MAX),
          p_consent: latest.consent,
          p_started_at: latest.startedAt,
          p_answers: buildAnswers(latest),
        });
        if (error) throw new Error(error.message || 'Сервер не ответил.');
        if (!data || (data.status !== 'saved' && data.status !== 'already_saved')) throw new Error('Неожиданный ответ сервера.');
        markDone();
        setState((s) => ({ ...s, screen: 'done' }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('submit failed', msg);
        setSubmitError(msg);
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    };

    const goNext = () => {
      if (!complete) return;
      if (isLast) void submit();
      else setState((s) => ({ ...s, qIndex: s.qIndex + 1 }));
    };

    return (
      <main className="page wide">
        {banner}
        <QuestionScreen
          question={q}
          number={state.qIndex + 1}
          total={state.questionOrder.length}
          emojiOrder={state.emojiOrders[qid]}
          slots={slots}
          onChange={(next) => setState((s) => ({ ...s, answers: { ...s.answers, [qid]: next } }))}
        />
        {submitError && (
          <div className="error-box" role="alert" data-testid="submit-error">
            <p>Не удалось сохранить ответы. Ваши ответы не потеряны — проверьте подключение к интернету и попробуйте ещё раз.</p>
            <p className="hint">Подробности: {submitError}</p>
          </div>
        )}
        <nav className="actions between">
          <button type="button" className="btn" onClick={goBack} disabled={submitting}>
            Назад
          </button>
          <button type="button" className="btn primary" onClick={goNext} disabled={!complete || submitting} data-testid="next">
            {isLast ? (submitting ? 'Сохранение…' : submitError ? 'Повторить отправку' : 'Завершить опрос') : 'Далее'}
          </button>
        </nav>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  return (
    <main className="page narrow">
      <div className="card done" data-testid="done">
        <h1>Спасибо за участие!</h1>
        <p>Ваши ответы успешно сохранены и будут использованы в анонимном виде для научного исследования.</p>
      </div>
    </main>
  );
}

function Blocking({ message }: { message: string }) {
  return (
    <main className="page narrow">
      <div className="error-box" role="alert">
        <p>Опрос временно недоступен.</p>
        <p className="hint">{message}</p>
      </div>
    </main>
  );
}
