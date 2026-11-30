import { describe, expect, it } from "vitest";
import { vocabulary } from "../src/data/vocabulary";
import {
  MODULE_QUIZ_AUDIO_MEANING_CHOICE_COUNT,
  MODULE_QUIZ_CLOZE_SIZE,
  MODULE_QUIZ_SIZE,
  buildClozeAnswer,
  buildClozeSentence,
  buildModuleQuizQuestions,
  buildModuleQuizScopes
} from "../src/lib/moduleQuiz";
import { createSeededRng } from "../src/lib/retrievalReview";

describe("module quiz", () => {
  function findByLegacyId(legacyId: string) {
    return vocabulary.find((entry) => entry.legacyIds?.includes(legacyId));
  }

  it.each([
    { modulo: "Módulo 1", count: 96, sizes: [40, 56], labels: ["Módulo 1 1-40", "Módulo 1 41-96"] },
    { modulo: "Módulo 6", count: 81, sizes: [40, 41], labels: ["Módulo 6 1-40", "Módulo 6 41-81"] },
    { modulo: "Módulo 2", count: 39, sizes: [39], labels: ["Módulo 2"] },
    { modulo: "Módulo 5", count: 65, sizes: [40, 25], labels: ["Módulo 5 1-40", "Módulo 5 41-65"] },
    { modulo: "Módulo 1", count: 124, sizes: [40, 60, 24], labels: ["Módulo 1 1-40", "Módulo 1 41-100", "Módulo 1 101-124"] }
  ])("partitions $count entries in $modulo into complete quiz scopes", ({ modulo, count, sizes, labels }) => {
    const entries = Array.from({ length: count }, (_, index) => ({ ...vocabulary[0], modulo, id: `test-${index}` }));
    const scopes = buildModuleQuizScopes(entries);

    expect(scopes.map((scope) => scope.entries.length)).toEqual(sizes);
    expect(scopes.map((scope) => scope.label)).toEqual(labels);
    expect(scopes.flatMap((scope) => scope.entries)).toEqual(entries);
  });

  it("blanks the target word in the Portuguese example sentence", () => {
    expect(buildClozeSentence(findByLegacyId("m1-casa")!)).toBe("A minha ____ fica perto.");
  });

  it.each([
    ["enfermeiro(a)", "A enfermeira trabalha no hospital.", "enfermeira"],
    ["professor(a)", "A professora explica o exercício.", "professora"],
    ["empregado(a) doméstico(a)", "A empregada doméstica chegou cedo.", "empregada doméstica"]
  ])("uses feminine example forms of %s as the cloze answer", (portuguese, examplePt, answer) => {
    expect(buildClozeAnswer({ ...vocabulary[0], portuguese, examplePt })).toBe(answer);
  });

  it("uses the actual sentence form as the cloze answer", () => {
    const refeicao = findByLegacyId("m10-refeicao");
    const sentirFalta = findByLegacyId("m10-sentir-falta-de");
    const dependerDe = findByLegacyId("m10-depender-de");
    const stress = findByLegacyId("m10-stress");

    expect(refeicao).toBeDefined();
    expect(sentirFalta).toBeDefined();
    expect(dependerDe).toBeDefined();
    expect(stress).toBeDefined();

    expect(buildClozeSentence(refeicao!)).toBe("Come as ____ a horas?");
    expect(buildClozeAnswer(refeicao!)).toBe("refeições");
    expect(buildClozeSentence(sentirFalta!)).toBe("Têm ____ do calor.");
    expect(buildClozeAnswer(sentirFalta!)).toBe("sentido falta");
    expect(buildClozeSentence(dependerDe!)).toBe("Lá em casa ____ mim.");
    expect(buildClozeAnswer(dependerDe!)).toBe("dependem de");
    expect(buildClozeAnswer(stress!)).toBeUndefined();
  });

  it("builds a 20-question multiple-choice quiz from a scope", () => {
    const scope = buildModuleQuizScopes(vocabulary).find((candidate) => candidate.modulo === "Módulo 1");
    expect(scope).toBeDefined();

    const questions = buildModuleQuizQuestions(scope!, vocabulary, "pt-en", {
      rng: createSeededRng(12)
    });

    expect(questions).toHaveLength(MODULE_QUIZ_SIZE);
    expect(questions[0].clozeSentence).toContain("____");
    expect(questions[0].translation).toBeTruthy();
    expect(questions[0].choices).toHaveLength(4);
    expect(questions[0].choices).toContain(questions[0].answer);
    expect(questions.slice(0, MODULE_QUIZ_CLOZE_SIZE).every((question) => question.format === "cloze")).toBe(true);
    expect(questions.slice(MODULE_QUIZ_CLOZE_SIZE).every((question) => question.format === "audioMeaning")).toBe(true);
    expect(questions.slice(MODULE_QUIZ_CLOZE_SIZE).every((question) => question.choices.length === MODULE_QUIZ_AUDIO_MEANING_CHOICE_COUNT)).toBe(true);
    expect(new Set(questions.map((question) => question.id)).size).toBe(questions.length);
  }, 10000);

  it("keeps multiple-choice answers inside the active scope when possible", () => {
    const scope = buildModuleQuizScopes(vocabulary).find((candidate) => candidate.modulo === "Módulo 1");
    expect(scope).toBeDefined();

    const scopeAnswers = new Set(scope!.entries.map(buildClozeAnswer).filter(Boolean));
    const questions = buildModuleQuizQuestions(scope!, vocabulary, "pt-en", {
      rng: createSeededRng(33)
    });

    const clozeQuestions = questions.filter((question) => question.format === "cloze");
    expect(clozeQuestions.every((question) => question.choices.every((choice) => scopeAnswers.has(choice)))).toBe(true);
  });

  it("can generate a different randomized 20 for a separate quiz run", () => {
    const scope = buildModuleQuizScopes(vocabulary).find((candidate) => candidate.modulo === "Módulo 1");
    expect(scope).toBeDefined();

    const firstRun = buildModuleQuizQuestions(scope!, vocabulary, "pt-en", { rng: createSeededRng(101) }).map(
      (question) => question.id
    );
    const secondRun = buildModuleQuizQuestions(scope!, vocabulary, "pt-en", { rng: createSeededRng(202) }).map(
      (question) => question.id
    );

    expect(secondRun).not.toEqual(firstRun);
  });
});
