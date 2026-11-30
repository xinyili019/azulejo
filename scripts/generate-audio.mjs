import { mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourcePath = join(root, "src", "data", "vocabulary.ts");
const situacoesSourcePath = join(root, "src", "data", "situacoes.ts");
const outputDir = join(root, "public", "audio", "pt");
const exampleOutputDir = join(outputDir, "examples");
const contextualExampleOutputDir = join(exampleOutputDir, "situacoes");
const situacoesOutputDir = join(outputDir, "situacoes");
const dialogoOutputDir = join(situacoesOutputDir, "dialogo");
const cartaoOutputDir = join(situacoesOutputDir, "cartao");
const force = process.argv.includes("--force");
const examplesOnly = process.argv.includes("--examples-only");
const onlyArgument = process.argv.find((argument) => argument.startsWith("--only="));
const onlyFileArgument = process.argv.find((argument) => argument.startsWith("--only-file="));
const onlyIds = onlyArgument
  ? new Set(onlyArgument.slice("--only=".length).split(",").filter(Boolean))
  : onlyFileArgument
    ? new Set(readFileSync(onlyFileArgument.slice("--only-file=".length), "utf8").split(/\s+/u).filter(Boolean))
    : null;
const voice = process.env.AZULEJO_TTS_VOICE ?? "Joana (Enhanced)";

const source = readFileSync(sourcePath, "utf8");
const situacoesSource = readFileSync(situacoesSourcePath, "utf8");
const entries = JSON.parse(
  source.match(/export const vocabulary: VocabularyEntry\[] = ([\s\S]*?) satisfies VocabularyEntry\[];/)?.[1] ?? "[]"
).map((entry) => ({
  id: entry.id,
  audioId: entry.legacyIds?.[0] ?? entry.id,
  portuguese: entry.portuguese,
  examplePt: entry.examplePt
}));
const manualIdsByTerm = new Map(entries.map((entry) => [normalizePortugueseTerm(entry.portuguese), entry.id]));
const manualAudioIdsById = new Map(entries.map((entry) => [entry.id, entry.audioId]));
const situacaoVocabularyRows = extractExportedJson("situacaoVocabularyRows");
const situacaoDialogueLines = extractExportedJson("situacaoDialogueLines");
const situacaoCheatSheetLines = extractExportedJson("situacaoCheatSheetLines");
const situacaoWordEntries = new Map();
const manualEntryIds = new Set(entries.map((entry) => entry.id));

for (const row of situacaoVocabularyRows) {
  const termKey = normalizePortugueseTerm(row.pt);
  const id = row.id ?? manualIdsByTerm.get(termKey) ?? createSituacaoId(row.pt);
  const audioId = manualAudioIdsById.get(id) ?? row.legacyIds?.[0] ?? id;
  const existingEntry = situacaoWordEntries.get(id);
  if (!existingEntry) {
    situacaoWordEntries.set(id, {
      id,
      audioId,
      portuguese: row.pt,
      examplePt: manualEntryIds.has(id) ? undefined : row.examplePt
    });
  } else if (!manualEntryIds.has(id) && !existingEntry.examplePt && row.examplePt) {
    existingEntry.examplePt = row.examplePt;
  }
}

function speechText(term) {
  return term
    .replace(/\b([\p{L}-]+)o\(a\)/gu, (_, stem) => `${stem}o ou ${stem}a`)
    .replace(/\b([\p{L}-]+)\(a\)/gu, (_, word) => `${word} ou ${word}a`)
    .replace(/\s*\/\s*/g, " ou ")
    .replace(/\s*\+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

function exists(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

mkdirSync(outputDir, { recursive: true });
mkdirSync(exampleOutputDir, { recursive: true });
mkdirSync(contextualExampleOutputDir, { recursive: true });
mkdirSync(dialogoOutputDir, { recursive: true });
mkdirSync(cartaoOutputDir, { recursive: true });

let generatedWords = 0;
let skippedWords = 0;
let generatedExamples = 0;
let skippedExamples = 0;
let generatedSituacaoLines = 0;
let skippedSituacaoLines = 0;

for (const entry of entries) {
  if (onlyIds && !onlyIds.has(entry.id)) continue;
  const outputPath = join(outputDir, `${entry.audioId}.m4a`);
  if (examplesOnly) {
    // Keep the word recording when only example sentences changed.
  } else if (!force && exists(outputPath)) {
    skippedWords += 1;
  } else {
    generateAudio(outputPath, speechText(entry.portuguese), entry.id);
    generatedWords += 1;
  }

  const exampleOutputPath = join(exampleOutputDir, `${entry.audioId}.m4a`);
  if (!force && exists(exampleOutputPath)) {
    skippedExamples += 1;
  } else {
    generateAudio(exampleOutputPath, speechText(entry.examplePt), `${entry.id} example`);
    generatedExamples += 1;
  }
}

for (const entry of situacaoWordEntries.values()) {
  if (onlyIds && !onlyIds.has(entry.id)) continue;
  // Module entries already have recordings. Distinct situation examples are handled below.
  if (manualEntryIds.has(entry.id)) continue;
  const outputPath = join(outputDir, `${entry.audioId}.m4a`);
  if (examplesOnly) {
    // Keep the word recording when only example sentences changed.
  } else if (!force && exists(outputPath)) {
    skippedWords += 1;
  } else {
    generateAudio(outputPath, speechText(entry.portuguese), entry.id);
    generatedWords += 1;
  }

  if (entry.examplePt) {
    const exampleOutputPath = join(exampleOutputDir, `${entry.audioId}.m4a`);
    if (!force && exists(exampleOutputPath)) {
      skippedExamples += 1;
    } else {
      generateAudio(exampleOutputPath, speechText(entry.examplePt), `${entry.id} example`);
      generatedExamples += 1;
    }
  }
}

const baseExampleById = new Map(entries.map((entry) => [entry.id, entry.examplePt]));
for (const entry of situacaoWordEntries.values()) {
  if (!baseExampleById.has(entry.id)) baseExampleById.set(entry.id, entry.examplePt);
}
let generatedContextualExamples = 0;
let skippedContextualExamples = 0;
for (const row of situacaoVocabularyRows) {
  if (!row.examplePt || row.examplePt === baseExampleById.get(row.id)) continue;
  if (onlyIds && !onlyIds.has(row.id)) continue;
  const outputPath = join(contextualExampleOutputDir, `${row.situacao}-${row.id}.m4a`);
  if (!force && exists(outputPath)) {
    skippedContextualExamples += 1;
  } else {
    generateAudio(outputPath, speechText(row.examplePt), `${row.situacao} ${row.id} example`);
    generatedContextualExamples += 1;
  }
}

for (const line of situacaoDialogueLines) {
  if (onlyIds && !onlyIds.has(line.id)) continue;
  const outputPath = join(dialogoOutputDir, `${line.id}.m4a`);
  if (!force && exists(outputPath)) {
    skippedSituacaoLines += 1;
  } else {
    generateAudio(outputPath, speechText(line.pt), `${line.id} dialogue`);
    generatedSituacaoLines += 1;
  }
}

for (const line of situacaoCheatSheetLines) {
  if (onlyIds && !onlyIds.has(line.id)) continue;
  const outputPath = join(cartaoOutputDir, `${line.id}.m4a`);
  if (!force && exists(outputPath)) {
    skippedSituacaoLines += 1;
  } else {
    generateAudio(outputPath, speechText(line.pt), `${line.id} card`);
    generatedSituacaoLines += 1;
  }
}

function generateAudio(outputPath, text, label) {
  const rawOutputPath = `${outputPath}.raw.m4a`;
  const encodedOutputPath = `${outputPath}.aac.m4a`;

  const result = spawnSync("say", ["-v", voice, "-o", rawOutputPath, text], {
    encoding: "utf8"
  });

  if (result.status !== 0) {
    const details = result.stderr?.trim() || result.stdout?.trim() || `exit ${result.status}`;
    throw new Error(`Could not generate ${label}: ${details}`);
  }

  const encodeResult = spawnSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", rawOutputPath, "-map", "0:a:0", "-abort_on", "empty_output", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", encodedOutputPath],
    { encoding: "utf8" }
  );

  rmSync(rawOutputPath, { force: true });

  if (encodeResult.status !== 0) {
    rmSync(encodedOutputPath, { force: true });
    const details = encodeResult.stderr?.trim() || encodeResult.stdout?.trim() || `exit ${encodeResult.status}`;
    throw new Error(`Could not encode ${label} as AAC: ${details}`);
  }

  renameSync(encodedOutputPath, outputPath);
}

function extractExportedJson(name) {
  const marker = `export const ${name}:`;
  const start = situacoesSource.indexOf(marker);
  if (start < 0) {
    throw new Error(`Could not find ${name} in situacoes.ts`);
  }
  const assignmentStart = situacoesSource.indexOf(" = ", start);
  const assignmentEnd = situacoesSource.indexOf(";\n", assignmentStart);
  if (assignmentStart < 0 || assignmentEnd < 0) {
    throw new Error(`Could not parse ${name} in situacoes.ts`);
  }

  return JSON.parse(situacoesSource.slice(assignmentStart + 3, assignmentEnd));
}

function normalizePortugueseTerm(value) {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function createSituacaoId(portuguese) {
  const slug = portuguese
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `situacao-${slug || "termo"}`;
}

console.log(
  `Audio ready in public/audio/pt: words generated ${generatedWords}, skipped ${skippedWords}; examples generated ${generatedExamples}, skipped ${skippedExamples}; contextual examples generated ${generatedContextualExamples}, skipped ${skippedContextualExamples}; situacao sentences generated ${generatedSituacaoLines}, skipped ${skippedSituacaoLines}; manual total ${entries.length}, situacao words ${situacaoWordEntries.size}.`
);
