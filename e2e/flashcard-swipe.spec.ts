import { expect, test } from "@playwright/test";

type SwipeFrame = {
  word: string;
  opacity: number;
  contentOpacity: number;
  slotVisible: boolean;
  imprintOpacity: number;
  scale: number;
  time: number;
  right: number;
  scrollWidth: number;
};

type SwipeWindow = Window & { swipeSamples: SwipeFrame[] };

test.use({ viewport: { width: 390, height: 844 } });

test("drags the whole tile and grades a completed left swipe as Known", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase("azulejo");
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  });
  await page.reload();
  await page.getByRole("button", { name: /^Manual/ }).click();
  await page.getByRole("button", { name: "Skip tour" }).click();

  const shell = page.locator(".tile-shell");
  const tile = page.locator(".flip-tile");
  const firstWord = await page.locator(".tile-front .prompt").textContent();
  const bounds = await shell.boundingBox();
  expect(bounds).not.toBeNull();
  const startX = bounds!.x + bounds!.width * 0.7;
  const startY = bounds!.y + bounds!.height * 0.5;
  const slot = await shell.evaluate((element) => {
    const parent = element.parentElement!;
    const pseudo = getComputedStyle(parent, "::before");
    const imprint = getComputedStyle(parent, "::after");
    const artwork = getComputedStyle(element.querySelector(".tile-front")!, "::before");
    const tileBox = element.getBoundingClientRect();
    const parentBox = parent.getBoundingClientRect();
    const width = Number.parseFloat(pseudo.width);
    return {
      widthDelta: width - tileBox.width,
      heightDelta: Number.parseFloat(pseudo.height) - tileBox.height,
      topDelta: parentBox.top + Number.parseFloat(pseudo.top) - tileBox.top,
      leftDelta: parentBox.left + (parentBox.width - width) / 2 - tileBox.left,
      matchingRadius: pseudo.borderRadius === getComputedStyle(element).borderRadius,
      matchingArtwork: imprint.maskImage === artwork.backgroundImage,
      artworkInset: Number.parseFloat(imprint.paddingTop),
      tileInset: Number.parseFloat(getComputedStyle(element).paddingTop) + Number.parseFloat(artwork.top)
    };
  });
  expect(slot.matchingRadius).toBe(true);
  expect(slot.matchingArtwork).toBe(true);
  expect(slot.artworkInset).toBe(slot.tileInset);
  for (const delta of [slot.widthDelta, slot.heightDelta, slot.topDelta, slot.leftDelta]) {
    expect(Math.abs(delta)).toBeLessThan(1);
  }
  await page.evaluate(() => {
    const samples: SwipeFrame[] = [];
    const record = (time: number) => {
      const shell = document.querySelector<HTMLElement>(".tile-shell");
      if (!shell) return;
      const slot = getComputedStyle(shell.parentElement!, "::before");
      const imprint = getComputedStyle(shell.parentElement!, "::after");
      const motion = getComputedStyle(shell);
      samples.push({
        word: shell.querySelector(".tile-front .prompt")?.textContent ?? "",
        opacity: Number(motion.opacity),
        contentOpacity: Number(getComputedStyle(shell.firstElementChild!).opacity),
        slotVisible: slot.content === '""' && slot.backgroundImage.includes("at 50% 45%") && slot.borderTopWidth === "1px",
        imprintOpacity: Number(imprint.opacity),
        scale: new DOMMatrixReadOnly(motion.transform === "none" ? undefined : motion.transform).m11,
        time,
        right: shell.getBoundingClientRect().right,
        scrollWidth: document.documentElement.scrollWidth
      });
      if (samples.length < 120) requestAnimationFrame(record);
    };
    (window as SwipeWindow).swipeSamples = samples;
    requestAnimationFrame(record);
  });

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 140, startY + 4);
  expect(await shell.evaluate((element) => element.style.transform)).toContain("translateX(-140px)");
  expect(await shell.evaluate((element) => element.style.transform)).toContain("rotateY(-");
  expect(await tile.evaluate((element) => element.style.transform)).toBe("");
  expect(await shell.evaluate((element) => Number(getComputedStyle(element.parentElement!, "::after").opacity))).toBeGreaterThan(0.55);
  await page.screenshot({ path: testInfo.outputPath("swipe-3d-drag.png") });
  const releaseTime = await page.evaluate(() => performance.now());
  await page.mouse.up();

  await expect.poll(() => page.locator(".tile-front .prompt").textContent()).not.toBe(firstWord);
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await expect(shell).toHaveCSS("opacity", "1");
  await expect.poll(() => shell.evaluate((element) => element.style.transition)).toBe("");
  const samples = await page.evaluate(() => (window as SwipeWindow).swipeSamples);
  const incomingIndex = samples.findIndex((sample) => sample.word !== firstWord);
  expect(incomingIndex).toBeGreaterThan(0);
  const firstIncoming = samples[incomingIndex];
  expect(firstIncoming.opacity).toBeLessThan(0.1);
  expect(firstIncoming.contentOpacity).toBe(0);
  expect(firstIncoming.imprintOpacity).toBe(1);
  expect(firstIncoming!.time - releaseTime).toBeGreaterThan(300);
  expect(samples[incomingIndex - 1].right).toBeLessThanOrEqual(0);
  const gapFrames = samples.filter((sample) => sample.right <= 0 || sample.opacity < 0.01);
  expect(gapFrames.length).toBeGreaterThan(0);
  expect(gapFrames.every((sample) => sample.slotVisible)).toBe(true);
  const incomingTextFrames = samples.slice(incomingIndex).filter((sample) => sample.contentOpacity > 0);
  expect(incomingTextFrames.length).toBeGreaterThan(0);
  expect(Math.min(...incomingTextFrames.map((sample) => sample.opacity))).toBeGreaterThan(0.6);
  expect(Math.max(...incomingTextFrames.map((sample) => sample.scale))).toBeGreaterThan(1.003);
  await expect.poll(() => shell.evaluate((element) => getComputedStyle(element.parentElement!, "::after").opacity)).toBe("0.55");
  expect(Math.max(...samples.map((sample) => sample.scrollWidth))).toBeLessThanOrEqual(391);
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toBe("");
  await expect.poll(() => shell.evaluate((element) => element.style.willChange)).toBe("");
  await expect(shell).toHaveCSS("filter", "none");

  const secondWord = await page.locator(".tile-front .prompt").textContent();
  const nextBounds = await shell.boundingBox();
  await page.mouse.move(nextBounds!.x + nextBounds!.width * 0.7, nextBounds!.y + nextBounds!.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(nextBounds!.x + nextBounds!.width * 0.7 - 140, nextBounds!.y + nextBounds!.height * 0.5);
  await page.mouse.up();
  await expect.poll(() => page.locator(".tile-front .prompt").textContent()).not.toBe(secondWord);
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toBe("");
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await page.locator(".tile-back .tile-audio-icon").first().click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
});
