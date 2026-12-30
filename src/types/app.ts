export type GradeTier = 'tier1' | 'tier2' | 'tier3';

export type LanguageName =
  | 'English'
  | 'Hindi'
  | 'Telugu'
  | 'Tamil'
  | 'Kannada'
  | 'Marathi'
  | 'Bengali'
  | 'Gujarati'
  | 'Malayalam'
  | 'Punjabi';

export type ThemeMode = 'light' | 'dark';
export type NarrationSpeed = number;
export type LearningPace = 'foundational' | 'balanced' | 'fast';

export type LabType =
  | 'counting_blocks'
  | 'math_graph'
  | 'physics_circuit'
  | 'physics_motion'
  | 'chemistry_reaction'
  | 'fraction_ratio'
  | 'science_cycle';

export type VideoVisualType =
  | 'blocks'
  | 'wave'
  | 'circuit'
  | 'cycle'
  | 'molecules'
  | 'balance'
  | 'orbit'
  | 'trajectory';

export type AppView = 'chat' | 'labs' | 'quiz' | 'achievements';

export interface StudentProfile {
  name: string;
  grade: number; // 1..12
  language: LanguageName;
  theme: ThemeMode;
  fontSizePx: number; // 12..24
  narrationSpeed: number; // 0.5..2.0
  points: number;
  streak: number;
  lastLoginDate: string; // YYYY-MM-DD
  createdAt: string;
  learningPace: LearningPace;
  lowBandwidth: boolean;
}

export interface TopicProgressEntry {
  subject: string;
  topic: string;
  attempts: number;
  correct: number;
  lastPracticedAt: string;
}

export interface AttachmentPayload {
  kind: 'image' | 'file';
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl?: string;
}

export interface DoubtStep {
  title: string;
  detail: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachment?: {
    kind: 'image' | 'file';
    name: string;
    previewUrl?: string;
  };
  steps?: DoubtStep[];
  keyFormula?: string;
  topic?: string;
  subject?: string;
  needsLab?: boolean;
  labType?: LabType;
  labTitle?: string;
  realWorldExample?: string;
  nextTopics?: string[];
  originalQuestion?: string;
  isStreaming?: boolean;
  isError?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  updatedAt: string;
  messages: ChatMessage[];
}

export interface LabParameter {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
}

export interface CycleStage {
  label: string;
  description: string;
}

export interface LabData {
  id: string;
  labType: LabType;
  title: string;
  summary: string;
  equationLatex: string;
  mathMode?: 'equation' | 'derivatives' | 'limits' | 'coefficients';
  curveType?: 'linear' | 'quadratic' | 'sine' | 'exponential';
  circuitMode?: 'single' | 'series' | 'parallel';
  reactantsLabel?: string;
  productsLabel?: string;
  observationPrompt: string;
  parameters: LabParameter[];
  cycleStages?: CycleStage[];
  topic: string;
  subject: string;
  grade: number;
  language: LanguageName;
  savedAt: string;
  cached?: boolean;
  isBuiltIn?: boolean;
}

export interface VideoScene {
  sceneNumber: number;
  title: string;
  narration: string;
  caption: string;
  formulaLatex: string;
  svgMarkup?: string;
  visualType: VideoVisualType;
  visualLabels: string[];
  accentColor?: string;
  durationSeconds: number;
}

export interface VideoLessonData {
  id: string;
  title: string;
  subtitle: string;
  scenes: VideoScene[];
  topic: string;
  subject: string;
  grade: number;
  language: LanguageName;
  bcp47: string;
  savedAt: string;
  cached?: boolean;
  isBuiltIn?: boolean;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizData {
  title: string;
  subject: string;
  grade: number;
  language: LanguageName;
  questions: QuizQuestion[];
}

export const ALL_CLASSES = Array.from({length: 12}, (_, i) => i + 1);

export const ALL_LANGUAGES: Array<{name: LanguageName; nativeName: string; bcp47: string; ttsEngine: string}> = [
  {name: 'English', nativeName: 'English', bcp47: 'en-IN', ttsEngine: 'Kokoro-82M (af_heart)'},
  {name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', ttsEngine: 'Kokoro-82M (hf_alpha)'},
  {name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', ttsEngine: 'edge-tts (te-IN-ShrutiNeural)'},
  {name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', ttsEngine: 'edge-tts (ta-IN-PallaviNeural)'},
  {name: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', ttsEngine: 'edge-tts (kn-IN-SapnaNeural)'},
  {name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', ttsEngine: 'edge-tts (mr-IN-AarohiNeural)'},
  {name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', ttsEngine: 'edge-tts (bn-IN-TanishaaNeural)'},
  {name: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', ttsEngine: 'edge-tts (gu-IN-DhwaniNeural)'},
  {name: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN', ttsEngine: 'edge-tts (ml-IN-SobhanaNeural)'},
  {name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', ttsEngine: 'edge-tts (pa-IN-GurpreetNeural)'},
];

export function getTierForGrade(grade: number): GradeTier {
  if (grade <= 3) return 'tier1';
  if (grade <= 5) return 'tier2';
  return 'tier3';
}

export function getSubjectsForGrade(grade: number): string[] {
  return grade <= 5 ? ['Maths', 'Science', 'Social'] : ['Maths', 'Physics', 'Chemistry'];
}

export function getTierLabel(tier: GradeTier): string {
  if (tier === 'tier1') return 'Classes 1–3';
  if (tier === 'tier2') return 'Classes 4–5';
  return 'Classes 6–12';
}

export function getTierImage(tier: GradeTier): string {
  if (tier === 'tier1') return '/src/assets/images/tier_junior_explorer_1798557973131.jpg';
  if (tier === 'tier2') return '/src/assets/images/tier_middle_lab_1798557974674.jpg';
  return '/src/assets/images/tier_senior_academic_1798557973252.jpg';
}

export function getDefaultFontSizePx(tier: GradeTier): number {
  if (tier === 'tier1') return 18;
  if (tier === 'tier2') return 16;
  return 15;
}
