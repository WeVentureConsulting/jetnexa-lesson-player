export { RiseBlock, AccordionPageProvider, shuffleItems, formatKcFeedback } from './BlockRenderers';
export type { SourceBlock, AssetMap, PopoutAudioConfig, ButtonAudioConfig, VoRange } from './BlockRenderers';
export { default as AccordionPopout } from './AccordionPopout';
export { default as GoldAudioBar } from './GoldAudioBar';
export { default as CompletionSlide } from './CompletionSlide';
export type { CompletionSlideProps } from './CompletionSlide';
export { createGoldSlides, sanitizeGoldText, sanitizeGoldText as filterPresentationPrompts, sanitizeGoldRecord } from './slides';
export type { LessonRecord, GoldSlideGroup } from './slides';
export { useAudioExcerpt } from './useAudioExcerpt';
export type { AudioRange, AudioExcerpt, AudioSource } from './useAudioExcerpt';

export { cleanPresentationHtml, sanitizePresentationHtml, sanitizePresentationText, shouldShowCompletionHint, RiseImage, RiseAssetProvider, LockedTopAudioBar } from './BlockRenderers';
export { default as GoldPagedLesson } from './GoldPagedLesson';
export type { GoldPagedLessonProps, GoldPagedSlide } from './GoldPagedLesson';
export { default as GoldModulePlayer } from './GoldModulePlayer';
export type { GoldModulePlayerProps } from './GoldModulePlayer';
export type { PopoutAudioMap } from './GoldPagedLesson';
