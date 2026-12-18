import { DimensionCode, PsychometricItemDTO } from '@signalbench/contracts';

export interface WBPIItemDefinition extends PsychometricItemDTO {
  reverse_scored?: boolean;
  /** For FORCED_CHOICE: 'A' aligns with high pole, 'B' aligns with low pole (unless reverse_scored) */
  high_pole_choice?: 'A' | 'B';
}

export interface DimensionMetadata {
  code: DimensionCode;
  label: string;
  low_pole: string;
  balanced_pole: string;
  high_pole: string;
}

export const WBPI_DIMENSIONS: Record<DimensionCode, DimensionMetadata> = {
  DOM: {
    code: 'DOM',
    label: 'Assertiveness & Direction',
    low_pole: 'Consultative, consensus-seeking, accommodating in group decisions',
    balanced_pole: 'Situationally assertive while remaining open to group input',
    high_pole: 'Directive, decisive, comfortable setting direction and challenging assumptions',
  },
  EXT: {
    code: 'EXT',
    label: 'Social Interaction & Expression',
    low_pole: 'Reflective, prefers independent deep work and asynchronous communication',
    balanced_pole: 'Adapts smoothly between collaborative workshops and solo focus',
    high_pole: 'Energetic, conversational, gains momentum through frequent interaction',
  },
  PAT: {
    code: 'PAT',
    label: 'Pace & Tempo Preference',
    low_pole: 'Urgent, fast-paced, energized by rapid context switching and tight deadlines',
    balanced_pole: 'Adaptive tempo across both sprint bursts and steady execution',
    high_pole: 'Steady, methodical, prefers predictable cadence and uninterrupted concentration',
  },
  FRM: {
    code: 'FRM',
    label: 'Structure & Process Orientation',
    low_pole: 'Pragmatic, flexible, comfortable improvising without rigid specifications',
    balanced_pole: 'Uses structure where helpful while staying pragmatic about edge cases',
    high_pole: 'Process-driven, thorough, values clear standards, documentation, and compliance',
  },
  DEC: {
    code: 'DEC',
    label: 'Decision-Making Style',
    low_pole: 'Intuitive, rapid synthesis using pattern recognition and heuristics',
    balanced_pole: 'Balances empirical data with pragmatic judgment under time constraints',
    high_pole: 'Analytical, evidence-first, systematically weighs trade-offs and risks',
  },
  ADP: {
    code: 'ADP',
    label: 'Adaptability & Change Comfort',
    low_pole: 'Prefers stable priorities, well-defined scope, and incremental iteration',
    balanced_pole: 'Open to planned transitions when rationale and expectations are clear',
    high_pole: 'Thrives in ambiguity, welcomes shifting goals, and pivots quickly',
  },
  LED: {
    code: 'LED',
    label: 'Ownership & Leadership Tendency',
    low_pole: 'Specialist contributor focused on personal craft and clear individual scope',
    balanced_pole: 'Peer mentor who steps up to coordinate when a group lacks alignment',
    high_pole: 'Proactively coordinates initiatives, delegates outcomes, and rallies teams',
  },
  COL: {
    code: 'COL',
    label: 'Collaboration & Alignment',
    low_pole: 'Autonomous executor who prefers clear individual interfaces over constant sync',
    balanced_pole: 'Cooperative partner balancing independent execution with shared checkpoints',
    high_pole: 'High-alignment co-creator who prefers frequent pairing and shared ownership',
  },
};

/**
 * Original 40-item Workplace Behavioural Preferences Inventory (WBPI-40).
 * 5 items per dimension (4 Likert-5 + 1 Forced-Choice pair), including reverse-scored items
 * to support internal consistency verification.
 */
export const WBPI_40_ITEMS: WBPIItemDefinition[] = [
  // --- DOM: Assertiveness & Direction (5 items) ---
  {
    item_code: 'WBPI_DOM_01',
    dimension_code: 'DOM',
    item_type: 'LIKERT_5',
    prompt: 'When a team discussion stalls without a clear owner, I naturally step in to propose a concrete decision.',
    display_order: 1,
  },
  {
    item_code: 'WBPI_DOM_02',
    dimension_code: 'DOM',
    item_type: 'LIKERT_5',
    prompt: 'I prefer to let others set the direction of a project before sharing an opposing viewpoint.',
    reverse_scored: true,
    display_order: 2,
  },
  {
    item_code: 'WBPI_DOM_03',
    dimension_code: 'DOM',
    item_type: 'LIKERT_5',
    prompt: 'I am comfortable advocating firmly for a technical approach even when senior peers initially disagree.',
    display_order: 3,
  },
  {
    item_code: 'WBPI_DOM_04',
    dimension_code: 'DOM',
    item_type: 'LIKERT_5',
    prompt: 'I avoid pushing my own preference if doing so might slow down group harmony.',
    reverse_scored: true,
    display_order: 4,
  },
  {
    item_code: 'WBPI_DOM_05',
    dimension_code: 'DOM',
    item_type: 'FORCED_CHOICE',
    prompt: 'Which workplace approach feels more natural to you?',
    statement_a: 'Taking a decisive stance early so the team has a clear direction to react to.',
    statement_b: 'Facilitating broad consensus before proposing a firm direction.',
    high_pole_choice: 'A',
    display_order: 5,
  },

  // --- EXT: Social Interaction & Expression (5 items) ---
  {
    item_code: 'WBPI_EXT_01',
    dimension_code: 'EXT',
    item_type: 'LIKERT_5',
    prompt: 'Brainstorming aloud with colleagues helps me refine complex ideas faster than working silently.',
    display_order: 6,
  },
  {
    item_code: 'WBPI_EXT_02',
    dimension_code: 'EXT',
    item_type: 'LIKERT_5',
    prompt: 'After several back-to-back meetings, I need extended quiet solo time to feel productive again.',
    reverse_scored: true,
    display_order: 7,
  },
  {
    item_code: 'WBPI_EXT_03',
    dimension_code: 'EXT',
    item_type: 'LIKERT_5',
    prompt: 'I enjoy initiating conversations with teammates across different departments to stay connected.',
    display_order: 8,
  },
  {
    item_code: 'WBPI_EXT_04',
    dimension_code: 'EXT',
    item_type: 'LIKERT_5',
    prompt: 'I prefer sharing updates through concise written notes rather than live verbal discussions.',
    reverse_scored: true,
    display_order: 9,
  },
  {
    item_code: 'WBPI_EXT_05',
    dimension_code: 'EXT',
    item_type: 'FORCED_CHOICE',
    prompt: 'When starting a new project, which environment energizes you more?',
    statement_a: 'A lively kickoff workshop with open group discussion.',
    statement_b: 'A quiet review of written goals followed by focused individual exploration.',
    high_pole_choice: 'A',
    display_order: 10,
  },

  // --- PAT: Pace & Tempo Preference (5 items) ---
  {
    item_code: 'WBPI_PAT_01',
    dimension_code: 'PAT',
    item_type: 'LIKERT_5',
    prompt: 'I do my best work when I can focus deeply on one problem at a steady, unhurried pace.',
    display_order: 11,
  },
  {
    item_code: 'WBPI_PAT_02',
    dimension_code: 'PAT',
    item_type: 'LIKERT_5',
    prompt: 'I feel energized when juggling multiple urgent requests with rapid turnaround expectations.',
    reverse_scored: true,
    display_order: 12,
  },
  {
    item_code: 'WBPI_PAT_03',
    dimension_code: 'PAT',
    item_type: 'LIKERT_5',
    prompt: 'I prefer completing an existing task thoroughly before shifting attention to a newly arrived request.',
    display_order: 13,
  },
  {
    item_code: 'WBPI_PAT_04',
    dimension_code: 'PAT',
    item_type: 'LIKERT_5',
    prompt: 'Slow, predictable routines quickly make me restless; I prefer fast-moving priorities.',
    reverse_scored: true,
    display_order: 14,
  },
  {
    item_code: 'WBPI_PAT_05',
    dimension_code: 'PAT',
    item_type: 'FORCED_CHOICE',
    prompt: 'Which work rhythm do you prefer over a typical week?',
    statement_a: 'A consistent, predictable schedule with long uninterrupted work blocks.',
    statement_b: 'A fast-changing schedule with rapid sprints and frequent short deliverables.',
    high_pole_choice: 'A',
    display_order: 15,
  },

  // --- FRM: Structure & Process Orientation (5 items) ---
  {
    item_code: 'WBPI_FRM_01',
    dimension_code: 'FRM',
    item_type: 'LIKERT_5',
    prompt: 'I prefer having clear checklists, acceptance criteria, and documented conventions before starting implementation.',
    display_order: 16,
  },
  {
    item_code: 'WBPI_FRM_02',
    dimension_code: 'FRM',
    item_type: 'LIKERT_5',
    prompt: 'Strict guidelines often slow down practical problem-solving when an informal approach would work.',
    reverse_scored: true,
    display_order: 17,
  },
  {
    item_code: 'WBPI_FRM_03',
    dimension_code: 'FRM',
    item_type: 'LIKERT_5',
    prompt: 'I double-check edge cases and formatting standards even when working under moderate time pressure.',
    display_order: 18,
  },
  {
    item_code: 'WBPI_FRM_04',
    dimension_code: 'FRM',
    item_type: 'LIKERT_5',
    prompt: 'I prefer figuring out the workflow as I go rather than designing a structured plan up front.',
    reverse_scored: true,
    display_order: 19,
  },
  {
    item_code: 'WBPI_FRM_05',
    dimension_code: 'FRM',
    item_type: 'FORCED_CHOICE',
    prompt: 'When delivering a feature, which strength describes you better?',
    statement_a: 'Ensuring every edge case, convention, and document matches agreed standards.',
    statement_b: 'Shipping a pragmatic working solution quickly and refining details later.',
    high_pole_choice: 'A',
    display_order: 20,
  },

  // --- DEC: Decision-Making Style (5 items) ---
  {
    item_code: 'WBPI_DEC_01',
    dimension_code: 'DEC',
    item_type: 'LIKERT_5',
    prompt: 'Before committing to a solution, I systematically compare measurable trade-offs and failure scenarios.',
    display_order: 21,
  },
  {
    item_code: 'WBPI_DEC_02',
    dimension_code: 'DEC',
    item_type: 'LIKERT_5',
    prompt: 'When data is incomplete, I trust my instinct and act quickly rather than waiting for more evidence.',
    reverse_scored: true,
    display_order: 22,
  },
  {
    item_code: 'WBPI_DEC_03',
    dimension_code: 'DEC',
    item_type: 'LIKERT_5',
    prompt: 'I look for reproducible metrics or benchmarks before recommending changes to an existing system.',
    display_order: 23,
  },
  {
    item_code: 'WBPI_DEC_04',
    dimension_code: 'DEC',
    item_type: 'LIKERT_5',
    prompt: 'I rely more on rapid pattern recognition than formal step-by-step analysis.',
    reverse_scored: true,
    display_order: 24,
  },
  {
    item_code: 'WBPI_DEC_05',
    dimension_code: 'DEC',
    item_type: 'FORCED_CHOICE',
    prompt: 'Under a tight deadline, how do you prefer to make a technical trade-off?',
    statement_a: 'Verify assumptions against available metrics and risk matrices first.',
    statement_b: 'Make a fast judgment call based on prior experience and iterate if needed.',
    high_pole_choice: 'A',
    display_order: 25,
  },

  // --- ADP: Adaptability & Change Comfort (5 items) ---
  {
    item_code: 'WBPI_ADP_01',
    dimension_code: 'ADP',
    item_type: 'LIKERT_5',
    prompt: 'When project requirements shift mid-sprint, I adjust my plan calmly without losing momentum.',
    display_order: 26,
  },
  {
    item_code: 'WBPI_ADP_02',
    dimension_code: 'ADP',
    item_type: 'LIKERT_5',
    prompt: 'Frequent changes in project direction significantly reduce my effectiveness.',
    reverse_scored: true,
    display_order: 27,
  },
  {
    item_code: 'WBPI_ADP_03',
    dimension_code: 'ADP',
    item_type: 'LIKERT_5',
    prompt: 'I enjoy working on ambiguous problems where the final specification evolves through experimentation.',
    display_order: 28,
  },
  {
    item_code: 'WBPI_ADP_04',
    dimension_code: 'ADP',
    item_type: 'LIKERT_5',
    prompt: 'I prefer roles where expectations and processes remain largely consistent quarter to quarter.',
    reverse_scored: true,
    display_order: 29,
  },
  {
    item_code: 'WBPI_ADP_05',
    dimension_code: 'ADP',
    item_type: 'FORCED_CHOICE',
    prompt: 'Which project environment brings out your best contribution?',
    statement_a: 'Evolving priorities where exploring new approaches is encouraged.',
    statement_b: 'Stable priorities where long-term execution plans stay predictable.',
    high_pole_choice: 'A',
    display_order: 30,
  },

  // --- LED: Ownership & Leadership Tendency (5 items) ---
  {
    item_code: 'WBPI_LED_01',
    dimension_code: 'LED',
    item_type: 'LIKERT_5',
    prompt: 'I naturally take responsibility for coordinating timelines and unblocking teammates on shared deliverables.',
    display_order: 31,
  },
  {
    item_code: 'WBPI_LED_02',
    dimension_code: 'LED',
    item_type: 'LIKERT_5',
    prompt: 'I feel most fulfilled focusing purely on my individual technical deliverables without managing others.',
    reverse_scored: true,
    display_order: 32,
  },
  {
    item_code: 'WBPI_LED_03',
    dimension_code: 'LED',
    item_type: 'LIKERT_5',
    prompt: 'I actively mentor newer teammates and help structure their tasks when workloads increase.',
    display_order: 33,
  },
  {
    item_code: 'WBPI_LED_04',
    dimension_code: 'LED',
    item_type: 'LIKERT_5',
    prompt: 'I prefer someone else to handle cross-team alignment and stakeholder communication.',
    reverse_scored: true,
    display_order: 34,
  },
  {
    item_code: 'WBPI_LED_05',
    dimension_code: 'LED',
    item_type: 'FORCED_CHOICE',
    prompt: 'In a multi-person initiative, which role do you gravitate toward?',
    statement_a: 'Organizing milestones, delegating pieces, and keeping everyone aligned.',
    statement_b: 'Owning a specialized technical component independently from start to finish.',
    high_pole_choice: 'A',
    display_order: 35,
  },

  // --- COL: Collaboration & Alignment (5 items) ---
  {
    item_code: 'WBPI_COL_01',
    dimension_code: 'COL',
    item_type: 'LIKERT_5',
    prompt: 'I prefer co-designing solutions closely with peers through pairing and shared reviews.',
    display_order: 36,
  },
  {
    item_code: 'WBPI_COL_02',
    dimension_code: 'COL',
    item_type: 'LIKERT_5',
    prompt: 'I work fastest when tasks are split cleanly so I can execute independently without frequent syncs.',
    reverse_scored: true,
    display_order: 37,
  },
  {
    item_code: 'WBPI_COL_03',
    dimension_code: 'COL',
    item_type: 'LIKERT_5',
    prompt: 'Regular check-ins and joint problem-solving improve the quality of my everyday work.',
    display_order: 38,
  },
  {
    item_code: 'WBPI_COL_04',
    dimension_code: 'COL',
    item_type: 'LIKERT_5',
    prompt: 'Group work often feels slower than splitting responsibilities and integrating at the end.',
    reverse_scored: true,
    display_order: 39,
  },
  {
    item_code: 'WBPI_COL_05',
    dimension_code: 'COL',
    item_type: 'FORCED_CHOICE',
    prompt: 'When solving a tough problem, which working style do you prefer?',
    statement_a: 'Pairing closely with teammates to co-create the solution together.',
    statement_b: 'Working independently on a well-defined slice and sharing the finished result.',
    high_pole_choice: 'A',
    display_order: 40,
  },
];

export function getPublicPsychometricItems(): PsychometricItemDTO[] {
  return WBPI_40_ITEMS.map(({ reverse_scored: _r, high_pole_choice: _h, ...pub }) => pub);
}
