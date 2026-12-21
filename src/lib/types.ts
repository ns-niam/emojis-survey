export type Emotion = 'positive' | 'negative';
export type Gender = 'female' | 'male' | 'other' | 'prefer_not_to_say';
export type Source = 'human' | 'ai';

/** One answer as sent to / validated by the backend. */
export interface AnswerPayload {
  question_id: string;
  presentation_order: number;
  emoji_1: string;
  emotion_1: Emotion;
  emoji_2: string | null;
  emotion_2: Emotion | null;
  emoji_presentation_order: string[];
  time_spent_seconds: number;
}

export interface ParticipantRow {
  participant_id: string;
  source: Source;
  survey_version: string;
  gender: Gender | null;
  age: number | null;
  consent: boolean | null;
  status: 'in_progress' | 'completed';
  started_at: string;
  completed_at: string | null;
  ai_run_id: string | null;
  ai_model_name: string | null;
  ai_model_version: string | null;
  ai_generation_date: string | null;
  ai_prompt_version: string | null;
  imported_at: string | null;
}

export interface ResponseRow {
  participant_id: string;
  question_id: string;
  question_text: string;
  presentation_order: number;
  slot_count: 1 | 2;
  emoji_1: string;
  emotion_1: Emotion;
  emoji_2: string | null;
  emotion_2: Emotion | null;
  completed_text: string;
  emoji_presentation_order: string[];
  time_spent_seconds: number | null;
}
