import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Question } from '../config/questions';
import { LANGUAGE } from '../config/survey.config';
import { TEXTS } from '../config/texts';
import type { Emotion } from '../lib/types';
import { placeEmoji, removeEmoji, setEmotion, type SlotAnswer } from './state';

interface Props {
  question: Question;
  number: number; // 1-based
  total: number;
  emojiOrder: string[];
  slots: SlotAnswer[];
  onChange: (slots: SlotAnswer[]) => void;
}

interface DragState {
  emoji: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean; // passed the movement threshold
}

const DRAG_THRESHOLD = 6;
const T = TEXTS[LANGUAGE];

/** Positions for 20 items: inner ring of 7, outer ring of 13 (percent of container). */
function ringPositions(n: number): { left: number; top: number }[] {
  const inner = Math.min(7, Math.round(n * 0.35));
  const outer = n - inner;
  const pos: { left: number; top: number }[] = [];
  const ring = (count: number, r: number, offset: number) => {
    for (let i = 0; i < count; i++) {
      const a = offset + (2 * Math.PI * i) / count - Math.PI / 2;
      pos.push({ left: 50 + r * Math.cos(a), top: 50 + r * Math.sin(a) });
    }
  };
  ring(inner, 19.5, 0);
  ring(outer, 37.5, Math.PI / outer);
  return pos;
}

export function QuestionScreen({ question, number, total, emojiOrder, slots, onChange }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);
  const suppressClick = useRef(false);
  const positions = ringPositions(emojiOrder.length);
  const used = new Set(slots.map((s) => s.emoji).filter(Boolean) as string[]);
  const hasEmptySlot = slots.some((s) => s.emoji === null);

  // Reset transient selection when the question changes.
  useEffect(() => {
    setSelected(null);
    setDrag(null);
    setHoverSlot(null);
  }, [question.id]);

  // Drop the selection if the selected emoji got used or no empty slot remains.
  useEffect(() => {
    if (selected && (used.has(selected) || !hasEmptySlot)) setSelected(null);
  }, [selected, hasEmptySlot, slots]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const place = (slotIndex: number, emoji: string) => {
    const next = placeEmoji(slots, slotIndex, emoji);
    if (next !== slots) onChange(next);
    setSelected(null);
  };

  const slotAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-slot-index]');
    if (!el) return null;
    const i = Number(el.getAttribute('data-slot-index'));
    return slots[i] && slots[i].emoji === null ? i : null;
  };

  // ---- Pointer-based drag (mouse, pen and touch) ----
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, emoji: string) => {
    suppressClick.current = false;
    if (used.has(emoji) || !hasEmptySlot) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ emoji, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false });
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const active = drag.active || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > DRAG_THRESHOLD;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, active });
    if (active) setHoverSlot(slotAt(e.clientX, e.clientY));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.active) {
      // A click may follow the drag on the same button; it is not a tap. Clear the flag
      // right after, because when the drop happens elsewhere no click is fired at all.
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const target = slotAt(e.clientX, e.clientY);
      if (target !== null) place(target, drag.emoji);
    }
    setDrag(null);
    setHoverSlot(null);
  };
  const onPointerCancel = () => {
    setDrag(null);
    setHoverSlot(null);
  };

  // ---- Tap / click / keyboard ----
  const onEmojiClick = (emoji: string) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (used.has(emoji) || !hasEmptySlot) return;
    setSelected((cur) => (cur === emoji ? null : emoji));
  };
  const onSlotClick = (i: number) => {
    if (slots[i].emoji !== null) {
      onChange(removeEmoji(slots, i)); // tap an inserted emoji to remove it
    } else if (selected) {
      place(i, selected);
    }
  };

  const twoSlots = question.slotCount === 2;

  return (
    <div className="question">
      <div className="progress" aria-live="polite">
        <div className="progress-label">
          {T.progress(number, total)}
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label={T.progress(number, total)}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={number}
        >
          <div className="progress-fill" style={{ width: `${(number / total) * 100}%` }} />
        </div>
      </div>

      <div className="question-grid">
        <section className="area-text" aria-label={T.textRegion}>
          <p className="reminder">{T.reminder}</p>
          <p className="sentence" data-testid="sentence">
            {question.segments.map((seg, i) => (
              <span key={i}>
                {seg && <span>{seg}</span>}
                {i < question.slotCount && (
                  <button
                    type="button"
                    data-slot-index={i}
                    data-testid={`slot-${i + 1}`}
                    className={
                      'slot' +
                      (slots[i].emoji ? ' filled' : ' empty') +
                      (hoverSlot === i ? ' drop-hover' : '') +
                      (selected && !slots[i].emoji ? ' awaiting' : '')
                    }
                    onClick={() => onSlotClick(i)}
                    aria-label={
                      slots[i].emoji
                        ? T.slotFilled(i + 1, slots[i].emoji!)
                        : T.slotEmpty(i + 1) + (selected ? T.slotEmptyWithSelection : '')
                    }
                  >
                    {slots[i].emoji ? <span className="emoji-glyph">{slots[i].emoji}</span> : <span className="slot-blank" />}
                    {twoSlots && <span className="slot-num" aria-hidden="true">{i + 1}</span>}
                  </button>
                )}
              </span>
            ))}
          </p>
        </section>

        <section className="area-picker" aria-label={T.emojiRegion}>
          <div className="emoji-circle" role="group" aria-label={T.emojiSetLabel}>
            {emojiOrder.map((emoji, i) => {
              const disabled = used.has(emoji);
              return (
                <button
                  key={emoji}
                  type="button"
                  data-testid="emoji-option"
                  data-emoji={emoji}
                  className={'emoji-option' + (selected === emoji ? ' selected' : '') + (drag?.active && drag.emoji === emoji ? ' dragging' : '')}
                  style={{ left: `${positions[i].left}%`, top: `${positions[i].top}%` }}
                  disabled={disabled}
                  aria-pressed={selected === emoji}
                  aria-label={emoji}
                  onPointerDown={(e) => onPointerDown(e, emoji)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                  onClick={() => onEmojiClick(emoji)}
                >
                  <span className="emoji-glyph">{emoji}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="area-emotion" aria-label={T.emotionRegion}>
          {slots.map((s, i) => (
            <fieldset key={i} className="emotion-group" data-testid={`emotion-${i + 1}`}>
              <legend>
                {T.emojiLabel(i + 1)}: <span className="emotion-emoji">{s.emoji ? <span className="emoji-glyph">{s.emoji}</span> : '—'}</span>
              </legend>
              {(['positive', 'negative'] as Emotion[]).map((val) => (
                <label key={val} className={'radio' + (s.emoji ? '' : ' disabled')}>
                  <input
                    type="radio"
                    name={`${question.id}-emotion-${i}`}
                    value={val}
                    checked={s.emotion === val}
                    disabled={!s.emoji}
                    onChange={() => onChange(setEmotion(slots, i, val))}
                  />
                  <span>{val === 'positive' ? T.positive : T.negative}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </section>
      </div>

      {drag?.active && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <span className="emoji-glyph">{drag.emoji}</span>
        </div>
      )}
    </div>
  );
}
