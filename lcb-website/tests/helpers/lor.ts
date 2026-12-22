import type { LorConfig, LorSubmission } from "@/content/lor";

/** Every name and claim here is made up for the tests. */
export const lorConfig: LorConfig = {
  open: true,
  closedMessage: "Applications reopen next month.",
  rules: [],
  questions: [
    { id: "full-name", type: "text", label: "Full Name", required: true, order: 1 },
    { id: "email", type: "text", label: "Email Address", required: true, order: 2 },
    { id: "phone", type: "text", label: "Phone Number", required: false, order: 3 },
    { id: "role-in-lcb", type: "text", label: "Your Role in LCB", required: true, order: 4 },
    { id: "contribution", type: "textarea", label: "Your Contributions to LCB", required: true, order: 5 },
  ],
};

export const lorAnswers = {
  "full-name": "Test Applicant",
  email: "applicant@example.com",
  "role-in-lcb": "Volunteer",
  contribution: "Helped at the registration desk.",
};

export function lorSubmission(id: string, over: Partial<LorSubmission> = {}): LorSubmission {
  return { id, answers: lorAnswers, submittedAt: "2026-01-02T03:04:05.000Z", status: "pending", ...over };
}
