/** What the coinholder result panel shows: where the count stands, the ZEC behind each answer, and each check made on it. */
export type ResultPhase = 'open' | 'counting' | 'final';
export type CheckState = 'passed' | 'pending' | 'failed';
export type ResultCheck = { id: string; label: string; state: CheckState; detail: string };
export type ResultAnswer = { label: string; zec: number };
export type ResultQuestion = { id: number; label: string; answers: ResultAnswer[] };
export type ResultLink = { label: string; href: string };
/** A community panel's own count of the same questions, in ballots, with the checks made on it and where it was read. */
export type PanelResult = {
  id: string;
  name: string;
  /** Where the panel votes and who runs the election: "SIV · Zcash Foundation", "Helios". */
  system: string;
  ballots: number | null;
  eligible: number | null;
  /** Ballots per answer for each question, once the panel's tally is released. */
  questions: Record<number, ResultAnswer[]>;
  checks: ResultCheck[];
  sources: ResultLink[];
  /** What is counted, when not ballots, and what the shares are of, when not the answers given. */
  unit?: 'ballots' | 'blocks';
  base?: number;
  /** Where the tally came from, and why, when not read from the panel's own system: said beside its source. */
  note?: string;
};
/** One electorate's checks, as a line that opens: the coinholders first, then each panel. */
export type AuditGroup = { id: string; name: string; system: string; checks: ResultCheck[]; sources: ResultLink[]; fingerprint: string | null; note?: string };
export function auditGroups(result: CoinholderResult): AuditGroup[] {
  return [
    { id: 'coinholders', name: 'Coinholders', system: 'Vote chain', checks: result.checks, sources: result.sources, fingerprint: result.fingerprint },
    ...(result.panels ?? []).map((panel): AuditGroup => ({ id: panel.id, name: panel.name, system: panel.system, checks: panel.checks, sources: panel.sources, fingerprint: null, note: panel.note })),
  ];
}
export const passedOf = (checks: ResultCheck[]) => checks.filter((check) => check.state === 'passed').length;
export type CoinholderResult = {
  /** Every question of the poll, so a panel's tally can show before the coinholders'. */
  labels?: { id: number; label: string }[];
  panels?: PanelResult[];
  phase: ResultPhase;
  closesAt: string;
  checkedAt: string | null;
  questions: ResultQuestion[];
  checks: ResultCheck[];
  fingerprint: string | null;
  sources: ResultLink[];
};

export const RESULT_STEPS = ['Poll closes', 'Last shares reach the chain', 'Tally published', 'Verification'] as const;
/** How many of the steps are behind us. */
export function stepsDone(result: Pick<CoinholderResult, 'phase' | 'checks'>, now: number, closesAt: number): number {
  if (result.phase === 'open') return now < closesAt ? 0 : 1;
  if (result.phase !== 'final') return result.checks.find((c) => c.id === 'shares')?.state === 'passed' ? 2 : 1;
  return result.checks.every((c) => c.state === 'passed') ? 4 : 3;
}
export const totalOf = (answers: ResultAnswer[]) => answers.reduce((sum, answer) => sum + answer.zec, 0);
export function share(answer: ResultAnswer, answers: ResultAnswer[], base?: number): number | null {
  const total = base ?? totalOf(answers);
  return total > 0 ? (answer.zec / total) * 100 : null;
}
/** One row per electorate for a question: the coinholders first, then each panel. Answers are null until that tally exists. */
export type ResultRow = { id: string; name: string; unit: 'ZEC' | 'ballots' | 'blocks'; answers: ResultAnswer[] | null; base?: number };
export function resultRows(result: CoinholderResult, question: number): ResultRow[] {
  return [
    { id: 'coinholders', name: 'Coinholders', unit: 'ZEC', answers: result.questions.find((q) => q.id === question)?.answers ?? null },
    ...(result.panels ?? []).map((panel): ResultRow => ({ id: panel.id, name: panel.name, unit: panel.unit ?? 'ballots', answers: panel.questions[question] ?? null, base: panel.base })),
  ];
}
/** The questions to list: all of them once any electorate has a tally. */
export function listedQuestions(result: CoinholderResult): { id: number; label: string }[] {
  const any = result.questions.length > 0 || (result.panels ?? []).some((panel) => Object.keys(panel.questions).length > 0);
  return any ? (result.labels ?? result.questions.map(({ id, label }) => ({ id, label }))) : [];
}
