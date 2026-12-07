import { AnswerStyle } from '../types';

export interface AnswerStyleOption {
  id: AnswerStyle;
  label: string;
  shortLabel: string;
  desc: string;
}

export const ANSWER_STYLE_OPTIONS: AnswerStyleOption[] = [
  {
    id: 'simple',
    label: 'Simple',
    shortLabel: 'Simple',
    desc: 'Clear, plain-language explanation with intuitive examples.',
  },
  {
    id: 'short',
    label: 'Concise (2M)',
    shortLabel: '2-Mark',
    desc: 'Ultra-brief definition and key points (2–4 lines).',
  },
  {
    id: 'exam',
    label: 'Exam bullets',
    shortLabel: 'Bullets',
    desc: 'Scannable revision bullets with bolded key terms.',
  },
  {
    id: 'detailed',
    label: 'Detailed (10M)',
    shortLabel: '10-Mark',
    desc: 'Structured long answer with sections, steps, and takeaways.',
  },
];

export function isValidAnswerStyle(value: unknown): value is AnswerStyle {
  return value === 'simple' || value === 'short' || value === 'exam' || value === 'detailed';
}

export function getAnswerStyleLabel(style?: AnswerStyle): string {
  return ANSWER_STYLE_OPTIONS.find((opt) => opt.id === style)?.label || 'Simple';
}
