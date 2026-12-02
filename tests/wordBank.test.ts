import { describe, expect, it } from "vitest";
import { getVocabularyForSituacao, wordBank } from "../src/data/wordBank";
import { getExampleAudioPath } from "../src/lib/audioPaths";
import { situacaoCheatSheetLines, situacaoDialogueLines, situacaoGroups, situacaoVocabularyRows } from "../src/data/situacoes";

const allSituationIds = situacaoGroups.flatMap((group) => group.items.map((item) => item.id));

const practicalSituationIds = [
  "supermercado_mercado",
  "cafe_restaurante",
  "consultorio_medico",
  "casa_reparacoes",
  "agua_luz_gas",
  "telemovel_internet",
  "trocas_devolucoes",
  "policia_documentos"
];

const bureaucracySituationIds = [
  "espaco_cidadao",
  "imt_carta_conducao",
  "conservatoria_registo_civil",
  "camara_municipal",
  "reconhecimento_diplomas",
  "consulado_documentos"
];

const bureaucracyCoverage: Record<string, string[]> = {
  espaco_cidadao: ["availability", "appointment", "documents", "cost", "assistance", "recovery", "confirmation", "tracking"],
  imt_carta_conducao: ["eligibility", "deadline", "appointment", "documents", "submission", "cost", "payment", "temporary-proof", "tracking"],
  conservatoria_registo_civil: ["eligibility", "documents", "legalisation", "format", "cost", "correction", "collection", "timing", "tracking"],
  camara_municipal: ["details", "evidence", "submission", "priority", "parking", "waste", "licence", "noise", "cost", "tracking"],
  reconhecimento_diplomas: ["route", "profession", "submission", "documents", "translation", "cost", "payment", "timing", "problem", "grade", "tracking"],
  consulado_documentos: ["appointment", "documents", "signature", "cost", "collection", "passport", "emergency", "legalisation", "civil-record", "timing", "tracking"]
};

describe("shared AIMA vocabulary", () => {
  it("uses one current entry across Manual and Situações while retaining the retired ID as an alias", () => {
    const matches = wordBank.filter((entry) => entry.id === "az-0658");

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      modulo: "Módulo 5",
      portuguese: "AIMA",
      english: "Agency for Integration, Migration and Asylum",
      zhHans: "移民与庇护融合署",
      zhHant: "移民與庇護融合署"
    });
    expect(matches[0].situacoes).toContain("aima");
    expect(matches[0].legacyIds).toContain("az-0215");
  });
});

describe("practical situations", () => {
  it.each(practicalSituationIds)("provides a complete %s study set", (situacao) => {
    expect(getVocabularyForSituacao(situacao)).toHaveLength(30);
    expect(situacaoDialogueLines.filter((line) => line.situacao === situacao)).toHaveLength(20);
    expect(situacaoCheatSheetLines.filter((line) => line.situacao === situacao)).toHaveLength(20);
  });
});

describe("situation examples", () => {
  it("uses the example written for each situation while retaining the shared vocabulary ID", () => {
    const recognition = getVocabularyForSituacao("reconhecimento_diplomas").find((entry) => entry.id === "az-0579");
    const consulate = getVocabularyForSituacao("consulado_documentos").find((entry) => entry.id === "az-0579");

    expect(recognition?.examplePt).toBe("Preencha o formulário para pedir o reconhecimento.");
    expect(consulate?.examplePt).toBe("Preencha o pedido antes de ir ao consulado.");
    expect(recognition?.exampleEn).toBe("Fill in the form to request recognition.");
    expect(getExampleAudioPath(recognition!)).toBe("audio/pt/examples/situacoes/reconhecimento_diplomas-az-0579.m4a");
    expect(getVocabularyForSituacao("supermercado_mercado").find((entry) => entry.id === "az-0162")?.examplePt).toBe("Pode dar-me uma fatura?");
    expect(getVocabularyForSituacao("agua_luz_gas").find((entry) => entry.id === "az-0162")?.examplePt).toBe("Podia dar-me uma fatura?");
  });

  it("limits repeated vocabulary examples and openings across situations", () => {
    const counts = new Map<string, number>();
    const openings = new Map<string, number>();
    const seenWithinSituation = new Set<string>();

    for (const row of situacaoVocabularyRows) {
      if (!row.examplePt) continue;
      const key = `${row.situacao}:${row.examplePt}`;
      expect(seenWithinSituation.has(key)).toBe(false);
      seenWithinSituation.add(key);
      counts.set(row.examplePt, (counts.get(row.examplePt) ?? 0) + 1);
      const opening = row.examplePt
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/gu, "")
        .toLocaleLowerCase("pt-PT")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .split(" ")
        .slice(0, 3)
        .join(" ");
      openings.set(opening, (openings.get(opening) ?? 0) + 1);
    }

    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
    expect(Math.max(...openings.values())).toBeLessThanOrEqual(3);
  });
});

describe("complete situation content", () => {
  it("keeps a location question and avoids repeating dialogue lines in professional cheat sheets", () => {
    const professionalIds = new Set(situacaoGroups.find((group) => group.label === "Contextos profissionais")?.items.map((item) => item.id));
    const cheatSheet = situacaoCheatSheetLines.filter((line) => professionalIds.has(line.situacao));
    const locationQuestions = cheatSheet.filter((line) => line.pt.startsWith("Onde posso encontrar "));
    expect(locationQuestions.map((line) => line.pt)).toEqual(["Onde posso encontrar o elevador de serviço?"]);

    const normalize = (text: string) => text.toLocaleLowerCase("pt-PT").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const dialogueLines = new Set(
      situacaoDialogueLines
        .filter((line) => professionalIds.has(line.situacao))
        .map((line) => `${line.situacao}:${normalize(line.pt)}`)
    );
    expect(cheatSheet.filter((line) => dialogueLines.has(`${line.situacao}:${normalize(line.pt)}`))).toEqual([]);
  });

  it.each(allSituationIds)("provides at least 20 dialogue and Cartao lines for %s", (situacao) => {
    expect(situacaoDialogueLines.filter((line) => line.situacao === situacao).length).toBeGreaterThanOrEqual(20);
    expect(situacaoCheatSheetLines.filter((line) => line.situacao === situacao).length).toBeGreaterThanOrEqual(20);
  });

  it.each(allSituationIds)("does not repeat generic Cartao sentence structures within %s", (situacao) => {
    const cards = situacaoCheatSheetLines.filter((line) => line.situacao === situacao);
    const patterns = [
      /^Queria informações sobre /u,
      /^Pode dar-me informações sobre /u,
      /^Preciso de esclarecer uma dúvida sobre /u,
      /^Com quem devo falar sobre /u,
      /^Onde posso encontrar informações sobre /u,
      /^Gostaria de saber mais sobre /u,
      /^Quem me pode orientar sobre /u,
      /^Tenho uma questão relacionada com /u,
      /^Consegue ajudar-me com uma dúvida sobre /u,
      /^A quem posso pedir esclarecimentos sobre /u,
      /^Pode explicar-me melhor o que preciso de saber sobre /u,
      /^Onde posso obter ajuda para questões sobre /u,
      /^Preciso de confirmar uma informação sobre /u,
      /^Há algum guia disponível sobre /u,
      /^Existe algum serviço de apoio para dúvidas sobre /u
    ];

    for (const pattern of patterns) {
      expect(cards.filter((line) => pattern.test(line.pt)).length).toBeLessThanOrEqual(1);
    }

    const structurePrefixes = cards.map((line) =>
      line.pt
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/gu, "")
        .toLocaleLowerCase("pt-PT")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .split(" ")
        .slice(0, 5)
        .join(" ")
    );
    expect(new Set(structurePrefixes).size).toBe(structurePrefixes.length);
  });
});

describe("bureaucracy situations", () => {
  it.each(bureaucracySituationIds)("covers the real-world tasks for %s without duplicating dialogue lines on the card", (situacao) => {
    const dialogue = situacaoDialogueLines.filter((line) => line.situacao === situacao);
    const card = situacaoCheatSheetLines.filter((line) => line.situacao === situacao);
    const purposes = new Set([...dialogue, ...card].map((line) => line.purpose));
    const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("pt-PT").replace(/[^a-záàâãçéêíóôõúü\s]/gu, "").replace(/\s+/gu, " ").trim();
    const dialogueText = new Set(dialogue.map((line) => normalize(line.pt)));

    expect(getVocabularyForSituacao(situacao).length).toBeGreaterThan(0);
    expect(bureaucracyCoverage[situacao].every((purpose) => purposes.has(purpose))).toBe(true);
    expect(card.some((line) => dialogueText.has(normalize(line.pt)))).toBe(false);
  });
});
