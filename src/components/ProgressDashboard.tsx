import { translateInstruction } from "../lib/instructionLanguages";
import type { ProgressState, SituacaoGroup, VocabularyEntry } from "../types";
import { getSituacaoSections } from "../lib/filtering";
import { summarizeByModulo, summarizeProgress } from "../lib/progress";
import type { UiCopy } from "../lib/i18n";

interface ProgressDashboardProps {
  entries: VocabularyEntry[];
  progress: ProgressState;
  ui: UiCopy;
  mode?: "manual" | "situacoes";
  situacaoGroups?: SituacaoGroup[];
  getModuleThemeLabel?: (modulo: string) => string | undefined;
  getSituacaoLabel?: (situacaoId: string, portugueseLabel: string) => string;
  getSituacaoGroupLabel?: (portugueseLabel: string) => string;
  onStartOver: () => void;
}

export function ProgressDashboard({
  entries,
  progress,
  ui,
  mode = "manual",
  situacaoGroups = [],
  getModuleThemeLabel,
  getSituacaoLabel,
  getSituacaoGroupLabel,
  onStartOver
}: ProgressDashboardProps) {
  const total = summarizeProgress(entries, progress);
  const byModulo = summarizeByModulo(entries, progress);
  const readinessLabel =
    mode === "situacoes"
      ? ui.locale === "en"
        ? translateInstruction("ready for your journey!", ui.instructionLocale ?? ui.locale)
        : ui.locale === "zhHans"
          ? "旅程准备度"
          : "旅程準備度"
      : ui.readyForExam;
  const situacaoReadinessGroups = situacaoGroups.map((group) => {
    const situationIds = new Set(group.items.map((item) => item.id));
    const groupEntries = entries.filter((entry) => entry.situacoes?.some((id) => situationIds.has(id)));

    return {
      id: group.label,
      label: getSituacaoGroupLabel?.(group.label) ?? group.label,
      stats: summarizeProgress(groupEntries, progress),
      sections: getSituacaoSections(group).map(({ label, items }) => ({
        id: label ?? group.label,
        label: label && (getSituacaoGroupLabel?.(label) ?? label),
        situations: items.map((item) => ({
          id: item.id,
          label: getSituacaoLabel?.(item.id, item.label) ?? item.label,
          stats: summarizeProgress(entries.filter((entry) => entry.situacoes?.includes(item.id)), progress)
        }))
      }))
    };
  });

  return (
    <aside className="dashboard" aria-label={ui.progressDashboard}>
      <div className="stat-main">
        <div className="stat-main-value">
          <span>{total.knownPercent}%</span>
          <span className="exam-readiness">{readinessLabel}</span>
        </div>
        <p>{ui.knownVocabulary}</p>
      </div>
      <div className="stats-row">
        <div>
          <strong>{total.reviewed}</strong>
          <span>{ui.reviewed}</span>
        </div>
        <div>
          <strong>{total.remaining}</strong>
          <span>{ui.remaining}</span>
        </div>
      </div>
      {mode === "situacoes" ? (
        <div className="situacao-readiness">
          {situacaoReadinessGroups.map(({ id, label, stats, sections }) => (
            <details className="situacao-readiness-group" key={id}>
              <summary className="situacao-readiness-group-summary">
                <span className="situacao-readiness-group-name">{label}</span>
                <progress value={stats.known} max={stats.total || 1} aria-label={`${label} readiness`} />
                <strong>{stats.known}/{stats.total}</strong>
              </summary>
              <div className="situacao-readiness-items">
                {sections.map((section) => (
                  <div className="situacao-readiness-section" key={section.id}>
                    {section.label && <h3>{section.label}</h3>}
                    {section.situations.map(({ id: situationId, label: situationLabel, stats: situationStats }) => (
                      <div className="module-row situacao-readiness-row" key={situationId}>
                        <span>{situationLabel}</span>
                        <progress
                          value={situationStats.known}
                          max={situationStats.total || 1}
                          aria-label={`${situationLabel} readiness`}
                        />
                        <strong>{situationStats.known}/{situationStats.total}</strong>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <div className="module-progress">
          {Object.entries(byModulo).map(([modulo, stats]) => (
            <div className="module-row" key={modulo}>
              <span>{formatProgressModuleLabel(ui.moduloLabel(modulo), getModuleThemeLabel?.(modulo))}</span>
              <progress value={stats.known} max={stats.total} aria-label={ui.moduleProgress(modulo)} />
              <strong>{stats.known}/{stats.total}</strong>
            </div>
          ))}
        </div>
      )}
      <button className="progress-start-over" type="button" onClick={onStartOver}>
        {ui.startOver}
      </button>
    </aside>
  );
}

function formatProgressModuleLabel(moduleLabel: string, themeLabel?: string) {
  const moduleNumber = moduleLabel.match(/\d+/u)?.[0] ?? moduleLabel;
  return themeLabel ? `${moduleNumber} · ${themeLabel}` : moduleNumber;
}
