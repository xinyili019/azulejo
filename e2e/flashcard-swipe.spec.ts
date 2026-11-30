import { expect, test } from "@playwright/test";

type SwipeFrame = {
  word: string;
  opacity: number;
  previewWord: string | null;
  right: number;
  scrollWidth: number;
};

type SwipeWindow = Window & { swipeSamples: SwipeFrame[] };

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("reveals the next word under a left drag and grades only a completed swipe", async ({ page }, testInfo) => {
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
  const prompt = tile.locator(".tile-front .prompt");
  const preview = page.locator(".tile-preview");
  const previewPrompt = preview.locator('[data-preview-face="next"] .prompt');
  const firstWord = await prompt.textContent();
  const nextWord = await previewPrompt.textContent();
  expect(nextWord).not.toBe(firstWord);
  await expect(preview).toBeHidden();
  await expect(preview).toHaveAttribute("aria-hidden", "true");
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

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 25, startY);
  await expect(preview).toBeVisible();
  await page.mouse.up();
  await expect(preview).toBeHidden();
  await expect(prompt).toHaveText(firstWord!);
  await expect(tile).toHaveAttribute("aria-pressed", "false");

  await page.evaluate(() => {
    const samples: SwipeFrame[] = [];
    const record = () => {
      const shell = document.querySelector<HTMLElement>(".tile-shell");
      if (!shell) return;
      const preview = shell.parentElement!.querySelector('[data-preview-face="next"]');
      samples.push({
        word: shell.querySelector(".tile-front .prompt")?.textContent ?? "",
        opacity: Number(getComputedStyle(shell).opacity),
        previewWord: preview && getComputedStyle(preview).visibility === "visible" ? preview.textContent : null,
        right: shell.getBoundingClientRect().right,
        scrollWidth: document.documentElement.scrollWidth
      });
      if (samples.length < 120 && samples.at(-1)?.word === samples[0].word) requestAnimationFrame(record);
    };
    (window as SwipeWindow).swipeSamples = samples;
    requestAnimationFrame(record);
  });

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 210, startY + 4);
  expect(await shell.evaluate((element) => element.style.transform)).toContain("translateX(-210px)");
  expect(await shell.evaluate((element) => element.style.transform)).toContain("rotateY(-");
  expect(await tile.evaluate((element) => element.style.transform)).toBe("");
  expect(await shell.evaluate((element) => Number(getComputedStyle(element.parentElement!, "::after").opacity))).toBeGreaterThan(0.55);
  await expect(preview).toBeVisible();
  await expect(prompt).toHaveText(firstWord!);
  expect(await preview.boundingBox()).toEqual(bounds);
  const previewFaceBounds = await preview.locator('[data-preview-face="next"]').boundingBox();
  expect(previewFaceBounds).not.toBeNull();
  const previewPosition = await previewPrompt.boundingBox();
  const dragPosition = await shell.boundingBox();
  expect(dragPosition!.x + dragPosition!.width).toBeLessThan(previewPosition!.x + previewPosition!.width);
  await page.screenshot({ path: testInfo.outputPath("swipe-next-word.png") });
  await page.mouse.up();

  await expect(prompt).toHaveText(nextWord!);
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await expect(preview).toBeHidden();
  expect(await shell.boundingBox()).toEqual(bounds);
  expect(await tile.locator(".tile-front").boundingBox()).toEqual(previewFaceBounds);
  expect(await prompt.boundingBox()).toEqual(previewPosition);
  await expect.poll(() => page.evaluate(() => (window as SwipeWindow).swipeSamples.at(-1)?.word)).toBe(nextWord);
  const samples = await page.evaluate(() => (window as SwipeWindow).swipeSamples);
  expect(samples.at(-1)?.opacity).toBe(1);
  const exitFrames = samples.filter((sample) => sample.right <= 0 || sample.opacity < 0.01);
  expect(exitFrames.length).toBeGreaterThan(0);
  expect(exitFrames.every((sample) => sample.previewWord === nextWord)).toBe(true);
  await expect.poll(() => shell.evaluate((element) => getComputedStyle(element.parentElement!, "::after").opacity)).toBe("0.55");
  expect(Math.max(...samples.map((sample) => sample.scrollWidth))).toBeLessThanOrEqual(391);
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toBe("");
  await expect.poll(() => shell.evaluate((element) => element.style.willChange)).toBe("");
  await expect(shell).toHaveCSS("filter", "none");

  const thirdWord = await previewPrompt.textContent();
  const nextBounds = await shell.boundingBox();
  const x = nextBounds!.x + nextBounds!.width * 0.7;
  const y = nextBounds!.y + nextBounds!.height * 0.5;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 140, y }] });
  await expect(preview).toBeVisible();
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(prompt).toHaveText(thirdWord!);
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toBe("");
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await page.locator(".tile-back .tile-audio-icon").first().click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
});

test("reveals the previous tile under a diagonal right drag and exits with mirrored motion", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Manual/ }).tap();
  await page.getByRole("button", { name: "Skip tour" }).tap();

  const tile = page.locator(".flip-tile");
  const prompt = tile.locator(".tile-front .prompt");
  const firstWord = await prompt.textContent();
  await tile.tap();
  await page.locator(".review-known").tap();
  await expect(prompt).not.toHaveText(firstWord!);
  await tile.tap();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await tile.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));

  const shell = page.locator(".tile-shell");
  const bounds = (await shell.boundingBox())!;
  const x = bounds.x + bounds.width * 0.25;
  const y = bounds.y + bounds.height * 0.5;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 245, y: y + 48 }] });
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toContain("translateX(245px)");
  const motion = await shell.evaluate((element) => element.style.transform);
  expect(motion).toMatch(/rotateY\([\d.]+deg\)/);
  const previousPrompt = page.locator('[data-preview-face="previous"] .prompt');
  await expect(previousPrompt).toBeVisible();
  await expect(previousPrompt).toHaveText(firstWord!);
  await expect(prompt).not.toHaveText(firstWord!);
  const previewPosition = await previousPrompt.boundingBox();
  const dragPosition = await shell.boundingBox();
  expect(dragPosition!.x).toBeGreaterThan(previewPosition!.x + previewPosition!.width * 0.75);
  await page.screenshot({ path: testInfo.outputPath("swipe-previous-word.png") });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  expect(await shell.evaluate((element) => element.style.transform)).toContain("translateX(115vw) translateZ(-140px) rotateY(38deg)");
  await expect(prompt).toHaveText(firstWord!);
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  expect(await prompt.boundingBox()).toEqual(previewPosition);
  await expect(page.locator(".dashboard .stats-row strong").first()).toHaveText("1");
});

test("accepts a right swipe as soon as the next card is visible", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Manual/ }).tap();
  await page.getByRole("button", { name: "Skip tour" }).tap();

  const shell = page.locator(".tile-shell");
  const prompt = shell.locator(".tile-front .prompt");
  const firstWord = await prompt.textContent();
  const bounds = (await shell.boundingBox())!;
  const x = bounds.x + bounds.width * 0.66;
  const y = bounds.y + bounds.height * 0.5;
  const touch = await page.context().newCDPSession(page);
  const touchStart = (x: number) => touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  const touchMove = (x: number) => touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  const touchEnd = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await touchStart(x);
  await touchMove(x - 165);
  await expect(page.locator(".tile-preview")).toBeVisible();
  await touchEnd();
  expect(await shell.evaluate((element) => element.style.opacity)).toBe("0");

  await touchStart(x);
  await touchMove(x + 110);
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toContain("translateX(110px)");
  await expect(page.locator('[data-preview-face="previous"] .prompt')).toBeVisible();
  await touchEnd();
  await expect(prompt).toHaveText(firstWord!);
  await expect(shell.locator(".flip-tile")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".dashboard .stats-row strong").first()).toHaveText("1");
});

test("right swipe crosses a session boundary but stops at the first word of the module", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Manual/ }).tap();
  await page.getByRole("button", { name: "Skip tour" }).tap();
  await page.getByRole("combobox", { name: "Module" }).selectOption("Módulo 2");

  const tile = page.locator(".flip-tile");
  const prompt = tile.locator(".tile-front .prompt");
  const shell = page.locator(".tile-shell");
  const touch = await page.context().newCDPSession(page);
  async function swipeRight() {
    const bounds = (await shell.boundingBox())!;
    const x = bounds.x + bounds.width * 0.35;
    const y = bounds.y + bounds.height * 0.5;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 110, y: y + 8 }] });
    await expect.poll(() => shell.evaluate((element) => element.style.transform)).toContain("translateX(");
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  const firstWord = await prompt.textContent();
  await swipeRight();
  await expect.poll(() => shell.evaluate((element) => element.style.transform)).toBe("");
  await expect(prompt).toHaveText(firstWord!);
  await expect(page.getByRole("button", { name: "Previous word" })).toBeDisabled();

  for (let index = 0; index < 19; index += 1) {
    await tile.tap();
    await page.locator(".review-known").tap();
  }
  const lastWordOfSession = await prompt.textContent();
  await tile.tap();
  await page.locator(".review-known").tap();
  await page.getByRole("button", { name: "Start next session" }).tap();
  const firstWordOfNextSession = await prompt.textContent();
  expect(firstWordOfNextSession).not.toBe(lastWordOfSession);

  await swipeRight();
  await expect(prompt).toHaveText(lastWordOfSession!);
  await expect(page.locator('[data-preview-face="next"] .prompt')).toHaveText(firstWordOfNextSession!);

  await tile.tap();
  await page.locator(".review-known").tap();
  await expect(prompt).toHaveText(firstWordOfNextSession!);
});
