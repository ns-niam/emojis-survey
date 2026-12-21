import { useCallback, useEffect, useRef, useState } from 'react';
import { AGE_MAX, AGE_MIN, CONTENT_IS_PLACEHOLDER, LANGUAGE } from '../config/survey.config';
import { TEXTS } from '../config/texts';
import { validateConfig } from '../config/validateConfig';
import { BACKEND_CONFIG_ERROR, supabase } from '../lib/supabase';
import type { Gender } from '../lib/types';
import { QuestionScreen } from './QuestionScreen';
import {
  buildAnswers,
  clearSavedProgress,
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

const T = TEXTS[LANGUAGE];
document.documentElement.lang = T.htmlLang;
document.title = T.pageTitle;

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: T.genderFemale },
  { value: 'male', label: T.genderMale },
  { value: 'other', label: T.genderOther },
  { value: 'prefer_not_to_say', label: T.genderPreferNot },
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

  const restartSurvey = () => {
    if (submittingRef.current || !window.confirm(T.restartConfirmation)) return;
    try {
      clearSavedProgress();
    } catch (error) {
      console.error('Could not clear saved survey progress', error);
      window.alert(T.restartError);
      return;
    }
    setSubmitError(null);
    setState(newState());
  };

  if (!supabase) return <Blocking message={BACKEND_CONFIG_ERROR} />;
  if (configErrors.length) return <Blocking message={'Survey configuration error: ' + configErrors.join(' ')} />;

  const banner = CONTENT_IS_PLACEHOLDER && state.screen !== 'done' && (
    <div className="dev-banner">{T.placeholderBanner}</div>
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
        <SurveyBrand />
        <h1>{T.surveyTitle}</h1>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            onContinue();
          }}
        >
          <fieldset className="field">
            <legend>{T.genderLabel}</legend>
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
              {T.ageLabel}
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
                {T.ageError(AGE_MIN, AGE_MAX)}
              </p>
            )}
          </div>

          <div className="consent">
            <p>{T.consentText}</p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={state.consent}
                onChange={(e) => setState((s) => ({ ...s, consent: e.target.checked }))}
              />
              <span>{T.consentCheckbox}</span>
            </label>
          </div>

          <div className="actions end">
            <button type="submit" className="btn primary" disabled={!canContinue}>
              {T.continueButton}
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
        <SurveyTopline onRestart={restartSurvey} />
        <div className="card">
          <p className="instructions">{T.instructions}</p>
          <div className="actions end">
            <button type="button" className="btn primary" onClick={() => setState((s) => ({ ...s, screen: 'question', qIndex: 0 }))}>
              {T.startButton}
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
          throw new Error(T.incompleteError);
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
        if (error) throw new Error(error.message || T.serverNoResponse);
        if (!data || (data.status !== 'saved' && data.status !== 'already_saved')) throw new Error(T.unexpectedResponse);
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
        <SurveyTopline onRestart={restartSurvey} />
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
            <p>{T.submitErrorText}</p>
            <p className="hint">{T.errorDetails}: {submitError}</p>
          </div>
        )}
        <nav className="actions between">
          <button type="button" className="btn" onClick={goBack} disabled={submitting}>
            {T.backButton}
          </button>
          <button type="button" className="btn primary" onClick={goNext} disabled={!complete || submitting} data-testid="next">
            {isLast ? (submitting ? T.savingButton : submitError ? T.retryButton : T.finishButton) : T.nextButton}
          </button>
        </nav>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  return (
    <main className="page narrow">
      <SurveyTopline onRestart={restartSurvey} />
      <div className="card done" data-testid="done">
        <div className="done-mark" aria-hidden="true">✓</div>
        <h1>{T.thanksTitle}</h1>
        <p>{T.thanksText}</p>
      </div>
    </main>
  );
}

function Blocking({ message }: { message: string }) {
  return (
    <main className="page narrow">
      <SurveyBrand />
      <div className="error-box" role="alert">
        <p>{T.unavailable}</p>
        <p className="hint">{message}</p>
      </div>
    </main>
  );
}

function SurveyBrand() {
  return (
    <div className="survey-brand" aria-hidden="true">
      <span className="brand-sparkle">✦</span>
      <span className="brand-face">😊</span>
      <span className="brand-sparkle">✦</span>
    </div>
  );
}

function SurveyTopline({ onRestart }: { onRestart: () => void }) {
  return (
    <div className="survey-topline">
      <SurveyBrand />
      <button type="button" className="btn small restart-button" onClick={onRestart}>
        {T.restartButton}
      </button>
    </div>
  );
}
