import type { LetterDetails, LetterSections } from "@/lib/lor-letter";

/** Fictional people and events, for tests and the sample render only. */
export const letterDetails: LetterDetails = {
  candidateName: "Test Applicant",
  candidateRole: "Volunteer",
  shortName: "Applicant",
  pronouns: "they",
  period: "January 2025 to June 2026",
  relationship: "Coordinated the volunteer team they served in",
  purpose: "graduate studies",
  confirmedFacts: "Staffed the registration desk at the Example Career Day, which 120 people attended.",
  recommenderName: "Sample Signatory",
  recommenderTitle: "Example Coordinator",
  recommenderEmail: "signatory@example.com",
  recommenderLinkedin: "linkedin.com/in/sample-signatory",
  reference: "LCB/LOR/2026/0001",
  date: "2026-07-05",
};

export const letterSections: LetterSections = {
  context:
    "I am pleased to recommend Test Applicant, who served as a Volunteer with LinkedIn Community Bangladesh from January 2025 to June 2026. I coordinated the volunteer team in which they served.",
  leadership:
    "Applicant staffed the registration desk at the Example Career Day, which 120 people attended. They greeted arrivals & kept the queue moving.",
  competence: "Applicant listens before answering, and is courteous when a queue is long and time is short.",
  readiness: "These habits will serve Applicant well in graduate studies, where patience and care matter.",
  closing: "I recommend Test Applicant for graduate studies. Please contact me if you need further information.",
};
