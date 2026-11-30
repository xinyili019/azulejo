import { translateLearningText } from "../lib/learningTranslations";
import { ChevronLeft, ChevronRight, RotateCcw, ThumbsUp, Volume2 } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type TransitionEvent
} from "react";
import { flushSync } from "react-dom";
import type { Direction, VocabularyEntry } from "../types";
import { getAnswer, getPrompt } from "../lib/filtering";
import type { UiCopy } from "../lib/i18n";
import { getExampleAudioPath, getWordAudioPath } from "../lib/audioPaths";
import { playPortugueseAudio } from "../lib/portugueseAudio";
import { getPortugueseBareText, getPortugueseTermParts } from "../lib/portugueseDisplay";
import { FlashcardScreenshot } from "./FlashcardScreenshot";

const AUTO_PLAY_DELAY_MS = 250;
const TILE_SWIPE_DISTANCE_PX = 80;
const SWIPE_FLICK_DISTANCE_PX = 40;
const SWIPE_FLICK_VELOCITY_PX_PER_MS = 0.5;
const HORIZONTAL_SWIPE_RATIO = 1.5;
const DRAG_LOCK_DISTANCE_PX = 8;

type SwipeTarget = "next" | "previous";

function setSlotReveal(tile: HTMLDivElement, value: number, timing = "0ms") {
  const style = tile.parentElement?.style;
  style?.setProperty("--slot-reveal-transition", timing);
  style?.setProperty("--slot-reveal", String(value));
}

function showSwipePreview(tile: HTMLDivElement, target?: SwipeTarget) {
  if (target) tile.dataset.swipePreview = target;
  else delete tile.dataset.swipePreview;
}

interface TilePointerGesture {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  direction: "horizontal" | "vertical" | null;
  pickedUpAt: number | null;
}

interface FlashcardProps {
  entry: VocabularyEntry;
  nextEntry?: VocabularyEntry;
  previousEntry?: VocabularyEntry;
  direction: Direction;
  revealed: boolean;
  autoPlayPronunciation: boolean;
  ui: UiCopy;
  studyAction?: ReactNode;
  onToggleReveal: () => void;
  onPrevious: () => void;
  onAgain: () => void;
  onKnown: () => void;
}

export function Flashcard({
  entry,
  nextEntry,
  previousEntry,
  direction,
  revealed,
  autoPlayPronunciation,
  ui,
  studyAction,
  onToggleReveal,
  onPrevious,
  onAgain,
  onKnown
}: FlashcardProps) {
  const [translationOpen, setTranslationOpen] = useState(false);
  const [activeAudioTarget, setActiveAudioTarget] = useState<"word" | "example" | null>(null);
  const audioRequestRef = useRef(0);
  const tileRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const tilePointerRef = useRef<TilePointerGesture | null>(null);
  const pendingExitRef = useRef<{ property: "transform" | "opacity"; finish: () => void } | null>(null);
  const motionTimerRef = useRef<number | null>(null);
  const suppressTileClickUntilRef = useRef(0);
  const translationId = `translation-${entry.id}`;
  const prompt = getPrompt(entry, direction);
  const canGoPrevious = Boolean(previousEntry);
  const answer = getAnswer(entry, direction);
  const exampleTranslation = getExampleTranslation(entry, direction);
  const hasExample = Boolean(entry.examplePt);
  const hasTranslation = Boolean(exampleTranslation);
  const cardTermSize = getCardTermSize(prompt);
  const cardAnswerSize = getCardTermSize(answer);
  const portugueseIsFront = isPortugueseFrontDirection(direction);
  const portugueseIsBackAnswer = !portugueseIsFront;
  const shouldAutoPlayPronunciation = autoPlayPronunciation && revealed;
  const autoPlayTrigger = `${entry.id}:${direction}:${revealed}`;

  useEffect(() => {
    setTranslationOpen(false);
  }, [entry.id, direction, revealed]);

  useEffect(() => {
    audioRequestRef.current += 1;
    setActiveAudioTarget(null);
  }, [entry.id, direction]);

  useLayoutEffect(() => {
    if (tileRef.current) resetTileMotion(tileRef.current);
    return () => {
      if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
      motionTimerRef.current = null;
      pendingExitRef.current = null;
      tilePointerRef.current = null;
    };
  }, [entry.id, direction]);

  function handleTileKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!pendingExitRef.current) onToggleReveal();
  }

  function handleTileClick(event: MouseEvent<HTMLDivElement>) {
    if (Date.now() < suppressTileClickUntilRef.current) {
      event.preventDefault();
      return;
    }
    onToggleReveal();
  }

  function handleTileClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!pendingExitRef.current && Date.now() >= suppressTileClickUntilRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function resetTileMotion(tile: HTMLDivElement) {
    tile.style.transform = "";
    tile.style.transition = "";
    tile.style.opacity = "";
    tile.style.willChange = "";
    tile.style.boxShadow = "";
    tile.style.scale = "";
    tile.style.backgroundColor = "";
    showSwipePreview(tile);
    delete tile.dataset.swipeExiting;
    tile.parentElement?.style.removeProperty("--slot-reveal-transition");
    tile.parentElement?.style.removeProperty("--slot-reveal");
  }

  function springBack(tile: HTMLDivElement) {
    const curve = "cubic-bezier(0.34, 1.25, 0.64, 1)";
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    tile.style.transition = reducedMotion
      ? `transform 340ms ${curve}, box-shadow 340ms ${curve}`
      : `transform 340ms ${curve}, box-shadow 340ms ${curve}, scale 340ms ${curve}`;
    tile.style.transform = reducedMotion ? "translateX(0)" : "translateX(0) translateZ(0) rotateY(0) rotateZ(0) scale(1)";
    tile.style.boxShadow = "";
    if (!reducedMotion) {
      tile.style.scale = "1";
      setSlotReveal(tile, 0, "300ms ease-out");
    }
    tile.style.willChange = "";
    if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
    motionTimerRef.current = window.setTimeout(() => {
      resetTileMotion(tile);
      motionTimerRef.current = null;
    }, 390);
  }

  function completeSwipe(tile: HTMLDivElement, target: SwipeTarget) {
    const goingNext = target === "next";
    const exitSide = goingNext ? -1 : 1;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const transitionProperty = reducedMotion ? "opacity" : "transform";
    const finishExit = () => {
      if (!pendingExitRef.current) return;
      pendingExitRef.current = null;
      if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
      motionTimerRef.current = null;
      // Keep the outgoing tile offscreen and the preview visible until React swaps the cards.
      flushSync(goingNext ? onKnown : onPrevious);
      if (tileRef.current === tile) resetTileMotion(tile);
    };
    pendingExitRef.current = { property: transitionProperty, finish: finishExit };
    tile.dataset.swipeExiting = "true";
    showSwipePreview(tile, (goingNext ? nextEntry : previousEntry) ? target : undefined);
    tile.style.backgroundColor = "var(--surface-cream)";
    // Establish the light surface before starting the tint transition.
    void tile.offsetWidth;
    if (reducedMotion) {
      tile.style.transition = "opacity 220ms ease-out, background-color 220ms ease-out";
    } else {
      const timing = "380ms cubic-bezier(0.25, 0.8, 0.3, 1)";
      setSlotReveal(tile, 1, timing);
      tile.style.transition = `transform ${timing}, opacity 180ms ease-out 105ms, background-color ${timing}, scale ${timing}`;
      tile.style.transform = `translateX(${exitSide * 115}vw) translateZ(-140px) rotateY(${exitSide * 38}deg) rotateZ(${exitSide * 6}deg) scale(0.96)`;
    }
    tile.style.opacity = "0";
    tile.style.backgroundColor = "var(--tile-far)";
    motionTimerRef.current = window.setTimeout(finishExit, 450);
  }

  function handleTilePointerDown(event: PointerEvent<HTMLElement>) {
    let tile = tileRef.current;
    if (!tile || tilePointerRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    const pendingExit = pendingExitRef.current;
    const target = event.target as Node;
    if (!tile.contains(target) && !(pendingExit && previewRef.current?.contains(target))) return;

    if (pendingExit) {
      // The incoming word is already visible. Transfer the new touch before the outgoing animation ends.
      pendingExit.finish();
      tile = tileRef.current;
      if (!tile) return;
      tile.firstElementChild?.setPointerCapture?.(event.pointerId);
    }
    suppressTileClickUntilRef.current = 0;
    if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
    motionTimerRef.current = null;
    resetTileMotion(tile);
    const now = event.timeStamp;
    tilePointerRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: now,
      lastX: event.clientX,
      lastTime: now,
      velocityX: 0,
      direction: null,
      pickedUpAt: null
    };
  }

  function handleTilePointerMove(event: PointerEvent<HTMLElement>) {
    const gesture = tilePointerRef.current;
    const tile = tileRef.current;
    if (!tile || !gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.direction && Math.hypot(dx, dy) >= DRAG_LOCK_DISTANCE_PX) {
      gesture.direction = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      suppressTileClickUntilRef.current = Date.now() + 500;
      if (gesture.direction === "horizontal") tile.setPointerCapture?.(event.pointerId);
    }
    if (gesture.direction !== "horizontal") return;
    event.preventDefault();
    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) gesture.velocityX = (event.clientX - gesture.lastX) / elapsed;
    gesture.lastX = event.clientX;
    gesture.lastTime = event.timeStamp;
    const dragX = dx > 0 && !canGoPrevious ? Math.min(dx * 0.25, 40) : dx;
    const preview = dragX < 0 && nextEntry ? "next" : dragX > 0 && previousEntry ? "previous" : undefined;
    showSwipePreview(tile, preview);
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const tileWidth = tile.offsetWidth || tile.getBoundingClientRect().width || 1;
    const p = Math.max(-1, Math.min(1, dragX / tileWidth));
    if (gesture.pickedUpAt === null) {
      gesture.pickedUpAt = event.timeStamp;
      tile.style.transition = "none";
      // Separate the pickup scale so the drag transform can track the pointer without a transition.
      if (!reducedMotion) tile.style.scale = String(1 / 1.02);
      void tile.offsetWidth;
      tile.style.transition = reducedMotion ? "box-shadow 140ms ease-out" : "scale 140ms ease-out, box-shadow 140ms ease-out";
      if (!reducedMotion) tile.style.scale = "1";
    } else if (event.timeStamp - gesture.pickedUpAt >= 140) {
      tile.style.transition = "none";
    }
    tile.style.willChange = "transform, box-shadow";
    tile.style.transform = reducedMotion
      ? `translateX(${dragX}px)`
      : `translateX(${dragX}px) translateZ(${p * 60}px) rotateY(${p * 22}deg) rotateZ(${p * 4}deg) scale(1.02)`;
    const depth = Math.abs(p);
    if (!reducedMotion) setSlotReveal(tile, Math.min(1, depth * 1.6));
    tile.style.boxShadow = `0 ${18 + depth * 8}px ${40 + depth * 18}px rgba(30, 43, 107, ${0.22 + depth * 0.04})`;
  }

  function endTilePointer(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const gesture = tilePointerRef.current;
    const tile = tileRef.current;
    if (!tile || !gesture || gesture.pointerId !== event.pointerId) return;
    tilePointerRef.current = null;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (Math.hypot(dx, dy) >= DRAG_LOCK_DISTANCE_PX) suppressTileClickUntilRef.current = Date.now() + 500;
    if (gesture.direction !== "horizontal") return;
    if (cancelled) {
      springBack(tile);
      return;
    }
    const averageVelocity = dx / Math.max(1, event.timeStamp - gesture.startTime);
    const leftVelocity = Math.min(gesture.velocityX, averageVelocity);
    const tileWidth = tile.offsetWidth || tile.getBoundingClientRect().width;
    if (dx < -tileWidth * 0.3 || (dx < -SWIPE_FLICK_DISTANCE_PX && leftVelocity < -SWIPE_FLICK_VELOCITY_PX_PER_MS)) {
      completeSwipe(tile, "next");
      return;
    }

    const rightVelocity = Math.min(gesture.velocityX, averageVelocity);
    const isRightSwipe = dx > Math.abs(dy) * HORIZONTAL_SWIPE_RATIO &&
      (dx >= TILE_SWIPE_DISTANCE_PX || (dx > SWIPE_FLICK_DISTANCE_PX && rightVelocity > SWIPE_FLICK_VELOCITY_PX_PER_MS));
    if (canGoPrevious && isRightSwipe) {
      completeSwipe(tile, "previous");
    } else {
      springBack(tile);
    }
  }

  function handleTileTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    const pendingExit = pendingExitRef.current;
    if (event.target === event.currentTarget && pendingExit?.property === event.propertyName) pendingExit.finish();
  }

  function handlePronunciation() {
    playTrackedAudio("word", getWordAudioPath(entry), getPortugueseBareText(entry));
  }

  function handleExamplePronunciation() {
    if (!entry.examplePt) return;
    playTrackedAudio("example", getExampleAudioPath(entry), entry.examplePt);
  }

  function playTrackedAudio(target: "word" | "example", path: string, text: string) {
    const requestId = audioRequestRef.current + 1;
    audioRequestRef.current = requestId;
    setActiveAudioTarget(target);
    playPortugueseAudio(path, text, () => {
      if (audioRequestRef.current === requestId) setActiveAudioTarget(null);
    });
  }

  function stopTileToggle(event: MouseEvent<HTMLElement>) {
    event.stopPropagation();
  }

  function renderBackAudioButton(target: "word" | "example", label: string, onClick: () => void) {
    return (
      <button
        className={`icon-button tile-audio-icon${activeAudioTarget === target ? " is-playing" : ""}`}
        type="button"
        disabled={!revealed}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
        aria-label={label}
        title={label}
      >
        <Volume2 size={16} aria-hidden="true" />
      </button>
    );
  }

  useEffect(() => {
    if (!shouldAutoPlayPronunciation) return;

    const timeoutId = window.setTimeout(() => {
      handlePronunciation();
    }, AUTO_PLAY_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [autoPlayTrigger, shouldAutoPlayPronunciation]);

  function renderPronunciationButton(className: string) {
    return (
      <button
        className={className}
        type="button"
        onClick={handlePronunciation}
        aria-label={ui.listen}
        title={ui.listen}
      >
        <Volume2 size={18} aria-hidden="true" />
        {ui.listen}
      </button>
    );
  }

  return (
      <section
        className="flashcard"
        aria-label={ui.flashcard}
        onPointerDown={handleTilePointerDown}
        onPointerMove={handleTilePointerMove}
        onPointerUp={(event) => endTilePointer(event, false)}
        onPointerCancel={(event) => endTilePointer(event, true)}
        onLostPointerCapture={(event) => {
          if (event.target === tileRef.current) endTilePointer(event, true);
        }}
        style={{
          "--card-term-size-adjustment": cardTermSize,
          "--card-answer-size-adjustment": cardAnswerSize,
          "--card-answer-scale": answer.length <= 26 ? 1.25 : answer.length <= 42 ? 1.12 : 1
        } as CSSProperties}
      >
      <div
        key={`${entry.id}:${direction}`}
        className="tile-shell"
        ref={tileRef}
        onClickCapture={handleTileClickCapture}
        onTransitionEnd={handleTileTransitionEnd}
      >
        <div
          className={`flip-tile ${revealed ? "is-revealed" : ""}`}
          role="button"
          tabIndex={0}
          onClick={handleTileClick}
          onKeyDown={handleTileKeyDown}
          aria-pressed={revealed}
          aria-label={revealed ? ui.hideAnswer : ui.revealAnswer}
        >
            <TileFront entry={entry} prompt={prompt} isPortuguese={portugueseIsFront} hidden={revealed} />
            <span className={`tile-face tile-back ${translationOpen ? "translation-is-open" : ""}`} aria-hidden={!revealed}>
              <span className="tile-content tile-content-back" dir="ltr">
                <span className="answer-pair">
                  <span className={`back-term-row answer-reference-row${portugueseIsFront ? " has-audio" : ""}`}>
                    {portugueseIsFront &&
                      renderBackAudioButton("word", `${ui.listen}: ${getPortugueseBareText(entry)}`, handlePronunciation)}
                    <span className="answer-reference" lang={portugueseIsFront ? "pt-PT" : undefined} onClick={portugueseIsFront ? stopTileToggle : undefined}>
                      {renderTerm(prompt, portugueseIsFront, entry)}
                    </span>
                    {portugueseIsFront && <span className="tile-audio-spacer" aria-hidden="true" />}
                  </span>
                  <span className={`back-term-row answer-row${portugueseIsBackAnswer ? " has-audio" : ""}`}>
                    {portugueseIsBackAnswer &&
                      renderBackAudioButton("word", `${ui.listen}: ${getPortugueseBareText(entry)}`, handlePronunciation)}
                    <span className="answer" lang={portugueseIsBackAnswer ? "pt-PT" : undefined} dir="auto" onClick={portugueseIsBackAnswer ? stopTileToggle : undefined}>
                      {renderTerm(answer, portugueseIsBackAnswer, entry)}
                    </span>
                    {portugueseIsBackAnswer && <span className="tile-audio-spacer" aria-hidden="true" />}
                  </span>
                </span>
                {(hasExample || hasTranslation) && (
                  <span className={`example-disclosure translation-disclosure ${translationOpen ? "open" : ""}`}>
                    {entry.examplePt && (
                      <span className="example example-with-audio" lang="pt-PT">
                        {renderBackAudioButton("example", `${ui.listen} ${ui.example}`, handleExamplePronunciation)}
                        <span>{entry.examplePt}</span>
                      </span>
                    )}
                    {exampleTranslation && (
                      <>
                        <button
                          className="example-toggle"
                          type="button"
                          disabled={!revealed}
                          aria-expanded={translationOpen}
                          aria-controls={translationId}
                          onClick={(event) => {
                            event.stopPropagation();
                            setTranslationOpen((current) => !current);
                          }}
                        >
                          <ChevronRight className="example-chevron" size={14} aria-hidden="true" />
                          {ui.translation}
                        </button>
                        <span id={translationId} className="example-body" aria-hidden={!translationOpen}>
                          <span className="example muted" dir="auto">{exampleTranslation}</span>
                        </span>
                      </>
                    )}
                  </span>
                )}
              </span>
            </span>
        </div>
      </div>
      {(nextEntry || previousEntry) && (
        <div className="tile-preview" ref={previewRef} aria-hidden="true">
          {nextEntry && (
            <TileFront entry={nextEntry} prompt={getPrompt(nextEntry, direction)} isPortuguese={portugueseIsFront} preview="next" />
          )}
          {previousEntry && (
            <TileFront entry={previousEntry} prompt={getPrompt(previousEntry, direction)} isPortuguese={portugueseIsFront} preview="previous" />
          )}
        </div>
      )}
      <div className={`flashcard-controls ${revealed ? "is-revealed" : ""}`}>
        {!revealed && renderPronunciationButton("pronunciation-control")}
        {revealed && (
          <div className="card-actions is-visible">
            <button className="secondary review-again" type="button" onClick={onAgain}>
              <RotateCcw size={18} aria-hidden="true" />
              {ui.again}
            </button>
            <button className="primary review-known" type="button" onClick={onKnown}>
              <ThumbsUp size={18} aria-hidden="true" />
              {ui.known}
            </button>
          </div>
        )}
        <button
          className={`secondary card-previous${canGoPrevious ? "" : " is-unavailable"}`}
          type="button"
          disabled={!canGoPrevious}
          onClick={onPrevious}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          {ui.previousWord}
        </button>
      </div>
      <div className="study-toggles flashcard-tools">
        {studyAction}
        <FlashcardScreenshot key={`${entry.id}:${direction}`} tileRef={tileRef} ui={ui} />
      </div>
    </section>
  );
}

function TileFront({ entry, prompt, isPortuguese, hidden, preview }: {
  entry: VocabularyEntry;
  prompt: string;
  isPortuguese: boolean;
  hidden?: boolean;
  preview?: SwipeTarget;
}) {
  return (
    <span
      className="tile-face tile-front"
      aria-hidden={hidden}
      data-preview-face={preview}
      style={preview ? { "--card-term-size-adjustment": getCardTermSize(prompt) } as CSSProperties : undefined}
    >
      <span className="tile-content" dir="ltr">
        <span className="prompt" lang={isPortuguese ? "pt-PT" : undefined}>
          {renderTerm(prompt, isPortuguese, entry)}
        </span>
      </span>
    </span>
  );
}

function renderTerm(text: string, isPortuguese: boolean, entry: VocabularyEntry) {
  if (!isPortuguese) return text;
  const parts = getPortugueseTermParts(entry);
  if (!parts.article) return parts.word;

  return (
    <>
      <span className="pt-article">{parts.article}</span>{" "}
      <span className="pt-headword">{parts.word}</span>
    </>
  );
}

function getExampleTranslation(entry: VocabularyEntry, direction: Direction) {
  if (direction.includes("zh-hans")) return entry.exampleZhHans;
  if (direction.includes("zh-hant")) return entry.exampleZhHant;
  return translateLearningText(entry.exampleEn, direction);
}

function isPortugueseFrontDirection(direction: Direction) {
  return direction.startsWith("pt-");
}

function getCardTermSize(prompt: string) {
  const length = prompt.trim().length;
  const words = prompt.trim().split(/\s+/).length;

  if (length <= 12 && words <= 2) {
    return "clamp(2.25rem, 6vw, 5.5rem)";
  }

  if (length <= 18 && words <= 3) {
    return "clamp(2.0625rem, 5.2vw, 4.8rem)";
  }

  if (length <= 26) {
    return "clamp(1.8125rem, 4.4vw, 4rem)";
  }

  return "clamp(1.5625rem, 3.6vw, 3.2rem)";
}
