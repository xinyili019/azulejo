import { translateLearningText } from "./learningTranslations";
import type { Direction, ProgressState, SituacaoGroup, VocabularyEntry } from "../types";
import { getCardProgress } from "./progress";
import { getPortugueseDisplayText } from "./portugueseDisplay";

export interface FilterOptions {
  modulo: string;
  onlyDue: boolean;
}

export function getModulos(entries: VocabularyEntry[]) {
  return Array.from(new Set(entries.map((entry) => entry.modulo).filter((modulo): modulo is string => Boolean(modulo))));
}

export function getSituacaoSections(group: SituacaoGroup) {
  const sections = new Map<string | undefined, SituacaoGroup["items"]>();
  for (const item of group.items) {
    const items = sections.get(item.section) ?? [];
    items.push(item);
    sections.set(item.section, items);
  }
  return Array.from(sections, ([label, items]) => ({ label, items }));
}

export function filterEntries(
  entries: VocabularyEntry[],
  progress: ProgressState,
  options: FilterOptions
): VocabularyEntry[] {
  return entries.filter((entry) => {
    const matchesModulo = options.modulo === "all" || entry.modulo === options.modulo;
    const cardProgress = getCardProgress(progress, entry.id);
    const matchesDue = !options.onlyDue || cardProgress.status !== "known";

    return matchesModulo && matchesDue;
  });
}

export function getPrompt(entry: VocabularyEntry, direction: Direction) {
  if (direction.startsWith("pt-")) return getPortugueseDisplayText(entry);
  if (direction === "en-pt") return translateLearningText(entry.english, direction);
  if (direction === "zh-hans-pt") return entry.zhHans;
  return entry.zhHant;
}

export function getAnswer(entry: VocabularyEntry, direction: Direction) {
  if (direction.startsWith("pt-") && !direction.includes("zh")) return translateLearningText(entry.english, direction);
  if (direction === "pt-zh-hans") return entry.zhHans;
  if (direction === "pt-zh-hant") return entry.zhHant;
  return getPortugueseDisplayText(entry);
}
