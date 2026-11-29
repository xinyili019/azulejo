import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Flashcard } from "../src/components/Flashcard";
import { vocabulary } from "../src/data/vocabulary";
import { getUiCopy } from "../src/lib/i18n";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard(canGoPrevious = true) {
  const onKnown = vi.fn();
  const onPrevious = vi.fn();
  const onToggleReveal = vi.fn();
  render(
    <Flashcard
      entry={vocabulary[0]}
      direction="pt-en"
      revealed={false}
      autoPlayPronunciation={false}
      ui={getUiCopy("pt-en")}
      onToggleReveal={onToggleReveal}
      onPrevious={onPrevious}
      previousEntry={canGoPrevious ? vocabulary[1] : undefined}
      onAgain={vi.fn()}
      onKnown={onKnown}
    />
  );
  return { tile: screen.getByRole("button", { name: "Reveal" }), onKnown, onPrevious, onToggleReveal };
}

function pointer(tile: HTMLElement, phase: "Down" | "Move" | "Up", x: number, y: number, timeStamp?: number) {
  const event = new MouseEvent(`pointer${phase.toLowerCase()}`, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "touch" } });
  if (timeStamp !== undefined) Object.defineProperty(event, "timeStamp", { value: timeStamp });
  fireEvent(tile, event);
}

function swipe(tile: HTMLElement, from: [number, number], to: [number, number]) {
  pointer(tile, "Down", from[0], from[1]);
  pointer(tile, "Move", to[0], to[1]);
  pointer(tile, "Up", to[0], to[1]);
}

function finishTransition(shell: HTMLElement, propertyName: string) {
  const event = new Event("transitionend", { bubbles: true });
  Object.defineProperty(event, "propertyName", { value: propertyName });
  fireEvent(shell, event);
}

describe("flashcard tile gestures", () => {
  it("grades a left swipe as Known even on the first card, without flipping", () => {
    const { tile, onKnown, onPrevious, onToggleReveal } = renderCard(false);
    const shell = tile.closest(".tile-shell") as HTMLDivElement;
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({ width: 390 } as DOMRect);
    pointer(shell, "Down", 300, 200);
    pointer(shell, "Move", 160, 205);
    expect(shell.style.transform).toContain("translateX(-140px)");
    expect(Number(shell.parentElement!.style.getPropertyValue("--slot-reveal"))).toBeCloseTo(140 / 390 * 1.6);
    expect(tile.style.transform).toBe("");
    expect(onKnown).not.toHaveBeenCalled();
    pointer(shell, "Up", 160, 205);
    expect(shell.style.transform).toContain("translateX(-115vw)");
    expect(shell.style.transition).toContain("380ms cubic-bezier(0.25, 0.8, 0.3, 1)");
    expect(shell.style.transition).toContain("opacity 210ms ease-out 170ms");
    expect(shell.parentElement!.style.getPropertyValue("--slot-reveal")).toBe("1");
    expect(onKnown).not.toHaveBeenCalled();
    finishTransition(shell, "transform");
    expect(shell.style.transform).toBe("");
    expect(shell.style.opacity).toBe("");
    expect(shell).not.toHaveAttribute("data-swipe-preview");
    finishTransition(shell, "transform");
    fireEvent.click(tile);
    expect(onKnown).toHaveBeenCalledTimes(1);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(onToggleReveal).not.toHaveBeenCalled();
  });

  it("keeps right swipe for Previous and ignores predominantly vertical movement", () => {
    const { tile, onKnown, onPrevious } = renderCard();
    const shell = tile.closest(".tile-shell") as HTMLDivElement;
    swipe(shell, [100, 200], [210, 205]);
    expect(shell).toHaveAttribute("data-swipe-preview", "previous");
    expect(shell.style.transform).toContain("translateX(115vw)");
    expect(onPrevious).not.toHaveBeenCalled();
    finishTransition(shell, "transform");
    swipe(shell, [280, 200], [175, 250]);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onKnown).not.toHaveBeenCalled();
  });

  it("uses a short, quick right swipe to go back", () => {
    const { tile, onKnown, onPrevious } = renderCard();
    const shell = tile.closest(".tile-shell") as HTMLDivElement;
    pointer(shell, "Down", 100, 200, 1000);
    pointer(shell, "Move", 155, 212, 1020);
    pointer(shell, "Up", 155, 212, 1040);
    finishTransition(shell, "transform");
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onKnown).not.toHaveBeenCalled();
  });

  it("springs back below the threshold and leaves taps working", () => {
    const { tile, onKnown, onToggleReveal } = renderCard();
    const shell = tile.closest(".tile-shell") as HTMLDivElement;
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({ width: 390 } as DOMRect);
    swipe(shell, [250, 200], [230, 201]);
    expect(shell.style.transition).toContain("340ms cubic-bezier(0.34, 1.25, 0.64, 1)");
    expect(shell.style.transform).toContain("translateX(0)");
    expect(shell.parentElement!.style.getPropertyValue("--slot-reveal")).toBe("0");
    expect(shell.parentElement!.style.getPropertyValue("--slot-reveal-transition")).toBe("300ms ease-out");
    expect(onKnown).not.toHaveBeenCalled();
    pointer(shell, "Down", 250, 200);
    pointer(shell, "Up", 250, 200);
    fireEvent.click(tile);
    expect(onToggleReveal).toHaveBeenCalledTimes(1);
  });

  it("uses opacity without rotation when reduced motion is requested", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { tile, onKnown } = renderCard();
    const shell = tile.closest(".tile-shell") as HTMLDivElement;
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({ width: 390 } as DOMRect);
    pointer(shell, "Down", 300, 200);
    pointer(shell, "Move", 150, 202);
    expect(shell.style.transform).toBe("translateX(-150px)");
    expect(shell.parentElement!.style.getPropertyValue("--slot-reveal")).toBe("");
    pointer(shell, "Up", 150, 202);
    expect(shell.style.transition).toBe("opacity 220ms ease-out, background-color 220ms ease-out");
    expect(shell.style.transform).toBe("translateX(-150px)");
    finishTransition(shell, "opacity");
    expect(shell.style.opacity).toBe("");
    expect(onKnown).toHaveBeenCalledTimes(1);
  });
});
