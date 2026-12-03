export interface YoutubeReferenceLink {
  label: string;
  url: string;
}

export interface YoutubeChapterItem {
  timeSec: number;
  sourceTimeSec: number;
  formattedTime: string;
  title: string;
}

export interface YoutubeDescriptionData {
  topHashtags: string[];
  summaryParagraphs: string[];
  ctaText: string;
  referenceLinks: YoutubeReferenceLink[];
  chapters: YoutubeChapterItem[];
  bottomHashtags: string[];
  renderedText: string;
  charCount: number;
  maxCharLimit: number;
  totalRenderDurationSec: number;
  providerUsed?: string;
  generatedAtUtc?: string;
  edlVersion?: number;
  customInstruction?: string;
}

export interface CoverHeadlineSuggestion {
  videoTitle?: string;
  angleTag?: string;
  topWhiteLine: string;
  middleYellowLine: string;
  bottomRedBadge: string;
  backgroundPrompt?: string;
  visualRationale?: string;
}

export interface HarmonizePortraitRequest {
  portraitAssetKey: string;
  backgroundAssetKey: string;
  rimSide?: 'left' | 'right' | 'both' | string;
  rimColorHex?: string;
  rimStrength?: number;
  colorMatchStrength?: number;
}

export interface GenerateFreeformImageRequest {
  prompt: string;
  aspectRatio?: string;
  stylePreset?: string;
  includeText?: boolean;
  textOverlayInstruction?: string;
  projectId?: string;
}

export interface FreeformImageResult {
  assetKey: string;
  width: number;
  height: number;
  promptUsed: string;
  providerUsed: string;
  projectScope: string;
}

export interface CoverEraseStroke {
  points: number[];
  size: number;
  hardness?: number;
}

export interface CoverConceptResult {
  headlines: CoverHeadlineSuggestion[];
  backgroundPrompt: string;
  providerUsed: string;
}

export interface CoverBackgroundResult {
  assetKey: string;
  promptUsed: string;
  providerUsed: string;
}

export interface SpeakerCutoutResult {
  assetKey: string;
  width: number;
  height: number;
  timestampSec: number;
  score?: number;
  reason?: string;
  engine: string;
}

export interface PoseCandidate {
  rank: number;
  timestampSec: number;
  score: number;
  reason: string;
  hasHandGesture: boolean;
  previewAssetKey: string;
  cutoutAssetKey?: string | null;
  cutoutWidth: number;
  cutoutHeight: number;
}

export interface AutoBestPosesResult {
  bestCutout?: SpeakerCutoutResult | null;
  candidates: PoseCandidate[];
  sampledCount: number;
}

export type CoverLayerType =
  | 'ai_background'
  | 'speaker_cutout'
  | 'shape_rect'
  | 'text'
  | 'frame_border'
  | 'image'
  | 'brush';

export interface CoverLayer {
  id: string;
  type: CoverLayerType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  skewX?: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  zIndex: number;

  // Görsel / Dekupe Özellikleri
  assetKey?: string | null;
  flipX?: boolean;
  sourceTimestampSec?: number | null;
  blurRadius?: number;
  brightness?: number;
  contrast?: number;

  // Metin & Şekil Özellikleri
  text?: string;
  fontFamily?: string;
  fontWeight?: string;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  align?: 'left' | 'center' | 'right' | string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  cornerRadius?: number;

  // Çerçeve Özellikleri
  inset?: number;
  borderWidth?: number;

  // Gölge Özellikleri
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  shadowOpacity?: number;

  // Photoshop Katman Stili, Karışım Modu & Non-Destructive Renk/Maske Özellikleri
  blendMode?: string;
  saturation?: number;
  hue?: number;
  warmth?: number;
  sharpen?: number;
  rimGlowColor?: string;
  rimGlowBlur?: number;
  rimGlowOpacity?: number;
  gradientColor1?: string;
  gradientColor2?: string;
  gradientAngle?: number;
  shapeKind?: 'rect' | 'circle' | 'line' | 'arrow' | 'gradient_vignette' | string;
  points?: number[];
  eraseStrokes?: CoverEraseStroke[];
  baseAssetKey?: string | null;
}

export interface CoverDesign {
  templateId: string;
  videoTitle?: string;
  canvasWidth: number;
  canvasHeight: number;
  aiPrompt?: string;
  headlineSuggestions?: CoverHeadlineSuggestion[];
  poseCandidates?: PoseCandidate[];
  layers: CoverLayer[];
  updatedAtUtc?: string;
}

export interface YoutubePackageData {
  description?: YoutubeDescriptionData | null;
  coverDesign?: CoverDesign | null;
}

export interface GenerateYoutubeDescriptionRequest {
  customInstruction?: string;
  topHashtagCount?: number;
  bottomHashtagCount?: number;
  overrideProvider?: string;
  referenceLinksOverride?: YoutubeReferenceLink[];
  videoTitleOverride?: string;
}

export interface SaveYoutubeDescriptionRequest {
  renderedText: string;
  topHashtags?: string[];
  summaryParagraphs?: string[];
  ctaText?: string;
  referenceLinks?: YoutubeReferenceLink[];
  chapters?: YoutubeChapterItem[];
  bottomHashtags?: string[];
  customInstruction?: string;
}

export interface ChannelYoutubePreset {
  channelName: string;
  referenceSectionHeader: string;
  chaptersSectionHeader: string;
  referenceLinks: YoutubeReferenceLink[];
}

export interface AiCompositePortraitRequest {
  backgroundAssetKey: string;
  portraitAssetKey: string;
  speakerSide?: 'left' | 'right';
  customInstruction?: string;
}

export interface AiCompositePortraitResult {
  assetKey: string;
  providerUsed: string;
  width: number;
  height: number;
}
