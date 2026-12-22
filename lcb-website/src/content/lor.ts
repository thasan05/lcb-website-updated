export type LorQuestionType = "text" | "textarea" | "select" | "radio";

export interface LorQuestion {
  id: string;
  type: LorQuestionType;
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  order: number;
}

export interface LorConfig {
  open: boolean;
  closedMessage: string;
  rules: string[];
  questions: LorQuestion[];
}

/** One line of an application's letter history. Letter text is never stored. */
export interface LorLetterEvent {
  at: string;
  /** Typed by the admin: everyone shares one login, so it is their word. */
  by: string;
  action: "drafted" | "downloaded";
  /** The model that wrote the draft, or "template". */
  source: string;
  variant: "A" | "B";
  reference?: string;
}

export interface LorSubmission {
  id: string;
  answers: Record<string, string>;
  submittedAt: string;
  status: "pending" | "approved" | "rejected";
  notes?: string;
  letters?: LorLetterEvent[];
}
