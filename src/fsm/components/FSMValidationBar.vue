<template>
  <section
    class="fsm-validation-bar"
    :class="{
      'is-valid': validationPassed,
      'is-invalid': !validationPassed,
      'is-busy': busy,
    }"
    aria-label="FSM synthesis validation"
  >
    <div class="fsm-validation-bar__summary" aria-live="polite">
      <div
        class="fsm-validation-bar__status-pill"
        :class="
          validationPassed
            ? 'fsm-validation-bar__status-pill--valid'
            : 'fsm-validation-bar__status-pill--invalid'
        "
      >
        <svg
          v-if="validationPassed"
          class="fsm-validation-bar__status-icon"
          viewBox="0 0 20 20"
          aria-hidden="true"
        >
          <path
            d="M7.8 13.6 4.7 10.5l-1.4 1.4 4.5 4.5L16.8 7.4 15.4 6l-7.6 7.6Z"
            fill="currentColor"
          />
        </svg>
        <svg v-else class="fsm-validation-bar__status-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M10 1.7 19 17.5H1L10 1.7Zm0 4.1a1 1 0 0 0-1 1v4.4a1 1 0 1 0 2 0V6.8a1 1 0 0 0-1-1Zm0 9.1a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"
            fill="currentColor"
          />
        </svg>
        <div class="fsm-validation-bar__status-copy">
          <strong>{{ statusTitle }}</strong>
          <span>{{ statusSubtitle }}</span>
        </div>
      </div>

      <div
        class="fsm-validation-bar__alphabet"
        :class="{ 'fsm-validation-bar__alphabet--missing': alphabet.length === 0 }"
      >
        <span class="fsm-validation-bar__alphabet-label">Detected Alphabet</span>
        <strong class="fsm-validation-bar__alphabet-value">{{ alphabetDisplay }}</strong>
      </div>
    </div>

    <div class="fsm-validation-bar__rules" role="list" aria-label="FSM synthesis rules">
      <article
        v-for="rule in rules"
        :key="rule.key"
        class="fsm-validation-bar__rule"
        :class="{
          'is-pass': rule.status === 'pass',
          'is-fail': rule.status === 'fail',
          'is-pending': rule.status === 'pending',
        }"
        role="listitem"
      >
        <span class="fsm-validation-bar__rule-icon" aria-hidden="true">
          <svg v-if="rule.status === 'pass'" viewBox="0 0 20 20">
            <path
              d="M7.8 13.6 4.7 10.5l-1.4 1.4 4.5 4.5L16.8 7.4 15.4 6l-7.6 7.6Z"
              fill="currentColor"
            />
          </svg>
          <svg v-else-if="rule.status === 'fail'" viewBox="0 0 20 20">
            <path
              d="M10 1.7 19 17.5H1L10 1.7Zm0 4.1a1 1 0 0 0-1 1v4.4a1 1 0 1 0 2 0V6.8a1 1 0 0 0-1-1Zm0 9.1a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"
              fill="currentColor"
            />
          </svg>
          <svg v-else viewBox="0 0 20 20">
            <circle cx="10" cy="10" r="7" fill="currentColor" />
          </svg>
        </span>

        <div class="fsm-validation-bar__rule-copy">
          <strong class="fsm-validation-bar__rule-title">{{ rule.title }}</strong>
          <span class="fsm-validation-bar__rule-detail">{{ rule.detail }}</span>
        </div>
      </article>
    </div>

    <div v-if="errorMessages.length > 0" class="fsm-validation-bar__errors" aria-live="polite">
      <p class="fsm-validation-bar__errors-title">Blocking issues</p>
      <div class="fsm-validation-bar__error-list">
        <p
          v-for="(message, index) in errorMessages"
          :key="`${index}-${message}`"
          class="fsm-validation-bar__error-badge"
        >
          {{ message }}
        </p>
      </div>
    </div>

    <div class="fsm-validation-bar__actions">
      <button
        type="button"
        class="btn btn-xs custom-btn--primary fsm-validation-bar__action-button"
        :disabled="!canSynthesize"
        :aria-disabled="!canSynthesize"
        :aria-label="buttonAriaLabel"
        :title="actionTooltip"
        @click="emitSynthesize"
      >
        <span v-if="busy" class="fsm-validation-bar__action-spinner" aria-hidden="true" />
        <span>{{ actionLabel }}</span>
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";

import type { SynthesisIssue } from "../synthesis/AbstractSynthesizer";
import type { MooreSynthesisValidationResult } from "../synthesis/mooreSynthesizer";

type RuleStatus = "pass" | "fail" | "pending";

interface ValidationRuleDescriptor {
  key: string;
  title: string;
  issueCodes: string[];
  passDetail: string;
}

interface ValidationRuleViewModel {
  key: string;
  title: string;
  status: RuleStatus;
  detail: string;
}

const props = withDefaults(
  defineProps<{
    validation: MooreSynthesisValidationResult | null;
    busy?: boolean;
    disabled?: boolean;
    disabledReason?: string;
    synthesizeLabel?: string;
  }>(),
  {
    busy: false,
    disabled: false,
    disabledReason: "",
    synthesizeLabel: "Synthesize",
  },
);

const emit = defineEmits<{
  (event: "synthesize"): void;
}>();

const RULES: ValidationRuleDescriptor[] = [
  {
    key: "initial-state",
    title: "Single Initial State",
    issueCodes: ["missing-states", "invalid-initial-state-count"],
    passDetail: "Exactly one initial state is defined.",
  },
  {
    key: "coverage",
    title: "Complete Transition Coverage",
    issueCodes: [
      "missing-transitions",
      "missing-alphabet",
      "missing-transition-input",
      "invalid-input-symbol",
      "inconsistent-input-width",
      "incomplete-transition-coverage",
    ],
    passDetail: "Every state covers the full detected alphabet.",
  },
  {
    key: "determinism",
    title: "Deterministic Transitions",
    issueCodes: ["duplicate-transitions"],
    passDetail: "No duplicate source/input transitions were detected.",
  },
  {
    key: "outputs",
    title: "Valid Moore Outputs",
    issueCodes: ["missing-state-output", "invalid-state-output", "inconsistent-output-width"],
    passDetail: "Every state has a valid binary output with consistent width.",
  },
];

const validationIssues = computed(() => props.validation?.issues ?? []);
const errorMessages = computed(() => props.validation?.errors.map((issue) => issue.message) ?? []);
const alphabet = computed(() => props.validation?.alphabet ?? []);
const alphabetDisplay = computed(() =>
  alphabet.value.length > 0 ? `{${alphabet.value.join(", ")}}` : "{ }",
);
const validationPassed = computed(() => Boolean(props.validation?.isValid));
const passedRuleCount = computed(() => rules.value.filter((rule) => rule.status === "pass").length);

const statusTitle = computed(() => {
  if (props.busy) {
    return "Synthesizing Moore Machine";
  }

  return validationPassed.value ? "Ready to Synthesize" : "Validation Required";
});

const statusSubtitle = computed(() => {
  if (props.busy) {
    return "The FSM passed validation and synthesis is running.";
  }

  if (!props.validation) {
    return "Validation results will appear once the editor supplies an FSM graph.";
  }

  if (validationPassed.value) {
    return `All ${passedRuleCount.value} synthesis checks are passing.`;
  }

  return `${props.validation.errors.length} blocking issue${props.validation.errors.length === 1 ? "" : "s"} must be fixed before synthesis.`;
});

const rules = computed<ValidationRuleViewModel[]>(() =>
  RULES.map((descriptor) => {
    if (!props.validation) {
      return {
        key: descriptor.key,
        title: descriptor.title,
        status: "pending",
        detail: "Waiting for validation data from the editor.",
      };
    }

    const matchingIssue = findIssue(validationIssues.value, descriptor.issueCodes);

    return {
      key: descriptor.key,
      title: descriptor.title,
      status: matchingIssue ? "fail" : "pass",
      detail: matchingIssue?.message ?? descriptor.passDetail,
    };
  }),
);

const canSynthesize = computed(() => validationPassed.value && !props.disabled && !props.busy);

const actionTooltip = computed(() => {
  if (props.busy) {
    return "Synthesis is already running.";
  }

  if (props.disabledReason.trim()) {
    return props.disabledReason.trim();
  }

  if (!props.validation) {
    return "Validation results are not available yet.";
  }

  if (props.validation.isValid) {
    return "Generate a CircuitVerse circuit from this Moore machine.";
  }

  return "Fix the blocking validation issues before synthesizing.";
});

const actionLabel = computed(() => (props.busy ? "Synthesizing..." : props.synthesizeLabel));
const buttonAriaLabel = computed(() =>
  canSynthesize.value ? props.synthesizeLabel : `${props.synthesizeLabel} unavailable`,
);

function findIssue(issues: SynthesisIssue[], issueCodes: string[]) {
  return issues.find((issue) => issueCodes.includes(issue.code));
}

function emitSynthesize() {
  if (!canSynthesize.value) {
    return;
  }

  emit("synthesize");
}
</script>

<style scoped>
.fsm-validation-bar {
  --fsm-bar-panel: var(--bg-tabs, rgba(47, 47, 47, 0.92));
  --fsm-bar-panel-strong: var(--bg-navbar, #454545);
  --fsm-bar-border: var(--br-primary, rgba(255, 255, 255, 0.2));
  --fsm-bar-text: var(--text-panel, #f8fafc);
  --fsm-bar-text-muted: rgba(226, 232, 240, 0.8);
  --fsm-bar-success: #10b981;
  --fsm-bar-success-soft: rgba(16, 185, 129, 0.14);
  --fsm-bar-danger: #ef4444;
  --fsm-bar-danger-soft: rgba(239, 68, 68, 0.14);
  --fsm-bar-pending: rgba(148, 163, 184, 0.9);
  --fsm-bar-chip: rgba(255, 255, 255, 0.07);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 1rem 1.1rem;
  align-items: start;
  padding: 1rem 1.1rem;
  border-top: 1px solid var(--fsm-bar-border);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.03), transparent 40%), var(--fsm-bar-panel);
  color: var(--fsm-bar-text);
}

.fsm-validation-bar__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.8rem;
}

.fsm-validation-bar__status-pill,
.fsm-validation-bar__alphabet {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  min-height: 3rem;
  padding: 0.75rem 0.95rem;
  border-radius: 0.95rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(8px);
}

.fsm-validation-bar__status-pill {
  min-width: min(100%, 22rem);
}

.fsm-validation-bar__status-pill--valid {
  border-color: rgba(16, 185, 129, 0.32);
  background: linear-gradient(135deg, var(--fsm-bar-success-soft), rgba(255, 255, 255, 0.08));
}

.fsm-validation-bar__status-pill--invalid {
  border-color: rgba(239, 68, 68, 0.32);
  background: linear-gradient(135deg, var(--fsm-bar-danger-soft), rgba(255, 255, 255, 0.08));
}

.fsm-validation-bar__status-icon {
  width: 1.25rem;
  height: 1.25rem;
  flex: 0 0 auto;
}

.fsm-validation-bar__status-pill--valid .fsm-validation-bar__status-icon {
  color: var(--fsm-bar-success);
}

.fsm-validation-bar__status-pill--invalid .fsm-validation-bar__status-icon {
  color: var(--fsm-bar-danger);
}

.fsm-validation-bar__status-copy {
  display: grid;
  gap: 0.2rem;
}

.fsm-validation-bar__status-copy strong,
.fsm-validation-bar__alphabet-value,
.fsm-validation-bar__rule-title,
.fsm-validation-bar__errors-title {
  font-size: 0.88rem;
  font-weight: 800;
  line-height: 1.2;
}

.fsm-validation-bar__status-copy span,
.fsm-validation-bar__alphabet-label,
.fsm-validation-bar__rule-detail {
  font-size: 0.76rem;
  line-height: 1.45;
  color: var(--fsm-bar-text-muted);
}

.fsm-validation-bar__alphabet {
  min-width: 11rem;
}

.fsm-validation-bar__alphabet-label {
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.fsm-validation-bar__alphabet-value {
  white-space: nowrap;
}

.fsm-validation-bar__alphabet--missing {
  border-color: rgba(239, 68, 68, 0.28);
}

.fsm-validation-bar__rules {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.7rem;
  grid-column: 1 / 2;
}

.fsm-validation-bar__rule {
  display: flex;
  align-items: flex-start;
  gap: 0.72rem;
  padding: 0.8rem 0.9rem;
  border-radius: 0.9rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: var(--fsm-bar-chip);
}

.fsm-validation-bar__rule.is-pass {
  border-color: rgba(16, 185, 129, 0.28);
  background: linear-gradient(135deg, var(--fsm-bar-success-soft), rgba(255, 255, 255, 0.06));
}

.fsm-validation-bar__rule.is-fail {
  border-color: rgba(239, 68, 68, 0.28);
  background: linear-gradient(135deg, var(--fsm-bar-danger-soft), rgba(255, 255, 255, 0.06));
}

.fsm-validation-bar__rule.is-pending {
  border-color: rgba(148, 163, 184, 0.24);
}

.fsm-validation-bar__rule-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  margin-top: 0.08rem;
  flex: 0 0 auto;
}

.fsm-validation-bar__rule.is-pass .fsm-validation-bar__rule-icon {
  color: var(--fsm-bar-success);
}

.fsm-validation-bar__rule.is-fail .fsm-validation-bar__rule-icon {
  color: var(--fsm-bar-danger);
}

.fsm-validation-bar__rule.is-pending .fsm-validation-bar__rule-icon {
  color: var(--fsm-bar-pending);
}

.fsm-validation-bar__rule-icon svg {
  width: 100%;
  height: 100%;
}

.fsm-validation-bar__rule-copy {
  display: grid;
  gap: 0.22rem;
  min-width: 0;
}

.fsm-validation-bar__errors {
  grid-column: 1 / 2;
  display: grid;
  gap: 0.55rem;
}

.fsm-validation-bar__errors-title {
  margin: 0;
}

.fsm-validation-bar__error-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.fsm-validation-bar__error-badge {
  margin: 0;
  padding: 0.45rem 0.7rem;
  border-radius: 999px;
  border: 1px solid rgba(239, 68, 68, 0.26);
  background: rgba(239, 68, 68, 0.14);
  color: #fecaca;
  font-size: 0.76rem;
  font-weight: 700;
  line-height: 1.35;
}

.fsm-validation-bar__actions {
  grid-column: 2 / 3;
  grid-row: 1 / span 3;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.fsm-validation-bar__action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-width: 10rem;
  min-height: 2.9rem;
  padding: 0.7rem 1.1rem;
  border-radius: 999px;
  font-size: 0.88rem;
  font-weight: 800;
  box-shadow: 0 12px 26px rgba(15, 23, 42, 0.22);
}

.fsm-validation-bar__action-button:disabled {
  background: var(--disable, rgba(148, 163, 184, 0.32));
  color: var(--fsm-bar-text);
  box-shadow: none;
  cursor: not-allowed;
}

.fsm-validation-bar__action-spinner {
  width: 0.95rem;
  height: 0.95rem;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.32);
  border-top-color: rgba(255, 255, 255, 0.95);
  animation: fsm-validation-bar-spin 0.8s linear infinite;
}

@keyframes fsm-validation-bar-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1100px) {
  .fsm-validation-bar {
    grid-template-columns: 1fr;
  }

  .fsm-validation-bar__actions {
    grid-column: 1 / 2;
    grid-row: auto;
    justify-content: flex-start;
  }
}

@media (max-width: 720px) {
  .fsm-validation-bar {
    padding: 0.9rem;
  }

  .fsm-validation-bar__summary {
    flex-direction: column;
    align-items: stretch;
  }

  .fsm-validation-bar__alphabet,
  .fsm-validation-bar__status-pill {
    width: 100%;
  }

  .fsm-validation-bar__rules {
    grid-template-columns: 1fr;
  }

  .fsm-validation-bar__action-button {
    width: 100%;
  }
}
</style>
