export type DocumentFormat = 'PDF' | 'DOCX' | 'EPUB' | 'TXT' | 'MD' | 'HTML' | 'RTF';

export type NarratorVoiceId = 'Kore' | 'Charon' | 'Puck' | 'Fenrir' | 'Zephyr';

export type IntonationPresetId =
  | 'audiobook_warm'
  | 'storyteller_expressive'
  | 'academic_clear'
  | 'bedtime_calm'
  | 'documentary_crisp';

export type ReadingTheme = 'paper' | 'sepia' | 'night';

export interface BookSegment {
  id: string;
  chapterIndex: number;
  text: string;
  isHeading?: boolean;
  wordCount: number;
}

export interface BookChapter {
  index: number;
  title: string;
  startSegmentIndex: number;
  segmentCount: number;
}

export interface BookDocument {
  id: string;
  title: string;
  author: string;
  format: DocumentFormat;
  fileName: string;
  addedAt: string;
  coverImage?: string;
  coverAccent?: string;
  wordCount: number;
  estimatedMinutes: number;
  chapters: BookChapter[];
  segments: BookSegment[];
  lastSegmentIndex: number;
  bookmarks: number[];
  isSample?: boolean;
  recommendedVoice?: NarratorVoiceId;
  recommendedPreset?: IntonationPresetId;
  aiSummary?: string;
  aiIntonationNote?: string;
}

export interface VoiceOption {
  id: NarratorVoiceId;
  name: string;
  character: string;
  description: string;
  toneTag: string;
}

export interface IntonationPreset {
  id: IntonationPresetId;
  label: string;
  shortDesc: string;
  stylePrompt: string;
}

export type VoiceEngineId = 'gemini' | 'browser';

export interface VoiceSettings {
  engine: VoiceEngineId;
  voiceId: NarratorVoiceId;
  browserVoiceURI?: string;
  presetId: IntonationPresetId;
  customStyle: string;
  playbackRate: number;
  autoAdvance: boolean;
  prefetchNext: boolean;
}
