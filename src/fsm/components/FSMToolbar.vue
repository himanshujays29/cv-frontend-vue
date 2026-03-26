<template>
  <header class="fsm-toolbar" aria-label="FSM editor toolbar">
    <div class="fsm-toolbar__group fsm-toolbar__group--identity">
      <div class="fsm-toolbar__icon-shell" aria-hidden="true">
        <svg viewBox="0 0 32 32">
          <path
            d="M7 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm18 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM7 19a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm4-9h10M9.6 12.2l5.3 7.5M23 13v6"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2.2"
          />
        </svg>
      </div>

      <div class="fsm-toolbar__identity-copy">
        <p class="fsm-toolbar__eyebrow">Tools</p>
        <h1 class="fsm-toolbar__title">FSM Synthesizer</h1>
      </div>

      <span
        class="fsm-toolbar__status-badge"
        :class="{
          'is-unsaved': unsaved,
          'is-saving': saving,
          'is-saved': !unsaved && !saving,
        }"
      >
        {{ statusLabel }}
      </span>
    </div>

    <div class="fsm-toolbar__group fsm-toolbar__group--actions">
      <button
        type="button"
        class="fsm-toolbar__button"
        aria-label="Create a new finite state machine"
        title="New FSM"
        @click="emit('new')"
      >
        New
      </button>

      <button
        type="button"
        class="fsm-toolbar__button"
        :disabled="!canUndo"
        aria-label="Undo the last FSM change"
        title="Undo"
        @click="emit('undo')"
      >
        Undo
      </button>

      <button
        type="button"
        class="fsm-toolbar__button"
        :disabled="!canRedo"
        aria-label="Redo the previously undone FSM change"
        title="Redo"
        @click="emit('redo')"
      >
        Redo
      </button>

      <button
        type="button"
        class="fsm-toolbar__button"
        aria-label="Fit the FSM canvas to the viewport"
        title="Fit to Screen"
        @click="emit('fit')"
      >
        Fit
      </button>

      <div class="fsm-toolbar__menu-shell">
        <button
          type="button"
          class="fsm-toolbar__button"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'import'"
          title="Import FSM assets"
          @click="toggleMenu('import')"
        >
          Import
        </button>

        <div
          v-if="openMenu === 'import'"
          class="fsm-toolbar__menu"
          role="menu"
          aria-label="Import options"
        >
          <button type="button" class="fsm-toolbar__menu-item" role="menuitem" @click="handleMenuAction('import-json')">
            Import FSM JSON
          </button>
          <button
            type="button"
            class="fsm-toolbar__menu-item"
            role="menuitem"
            :disabled="!canImportProject"
            @click="handleMenuAction('import-project')"
          >
            Import from Project
          </button>
        </div>
      </div>

      <div class="fsm-toolbar__menu-shell">
        <button
          type="button"
          class="fsm-toolbar__button"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'export'"
          title="Export FSM assets"
          @click="toggleMenu('export')"
        >
          Export
        </button>

        <div
          v-if="openMenu === 'export'"
          class="fsm-toolbar__menu"
          role="menu"
          aria-label="Export options"
        >
          <button type="button" class="fsm-toolbar__menu-item" role="menuitem" @click="handleMenuAction('export-json')">
            Export FSM JSON
          </button>
          <button
            type="button"
            class="fsm-toolbar__menu-item"
            role="menuitem"
            :disabled="!hasSynthesisResult"
            @click="handleMenuAction('export-csv')"
          >
            Export Truth Table CSV
          </button>
          <button
            type="button"
            class="fsm-toolbar__menu-item"
            role="menuitem"
            :disabled="!hasSynthesisResult"
            @click="handleMenuAction('export-txt')"
          >
            Export Boolean Expressions TXT
          </button>
          <button
            type="button"
            class="fsm-toolbar__menu-item"
            role="menuitem"
            :disabled="!canExportCircuit"
            @click="handleMenuAction('export-circuit')"
          >
            Export Circuit (.cv)
          </button>
          <button type="button" class="fsm-toolbar__menu-item" role="menuitem" @click="handleMenuAction('export-png')">
            Export as PNG
          </button>
        </div>
      </div>

      <div v-if="recentDrafts.length > 0" class="fsm-toolbar__menu-shell">
        <button
          type="button"
          class="fsm-toolbar__button"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'drafts'"
          title="Load a recent local FSM draft"
          @click="toggleMenu('drafts')"
        >
          Recent Drafts
        </button>

        <div
          v-if="openMenu === 'drafts'"
          class="fsm-toolbar__menu"
          role="menu"
          aria-label="Recent FSM drafts"
        >
          <button
            v-for="draft in recentDrafts"
            :key="draft.key"
            type="button"
            class="fsm-toolbar__menu-item fsm-toolbar__menu-item--draft"
            role="menuitem"
            @click="handleDraftSelection(draft.key)"
          >
            <strong>{{ draft.title }}</strong>
            <span>{{ draft.stateCount }} states • {{ formatDraftTime(draft.updatedAt) }}</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        class="fsm-toolbar__button fsm-toolbar__button--primary"
        :disabled="saving"
        aria-label="Save FSM to the current project or local drafts"
        title="Save FSM"
        @click="emit('save')"
      >
        {{ saving ? "Saving..." : "Save FSM" }}
      </button>

      <button
        type="button"
        class="fsm-toolbar__button fsm-toolbar__button--primary"
        :disabled="synthDisabled"
        :title="synthTooltip"
        aria-label="Synthesize the FSM into a CircuitVerse circuit"
        @click="emit('synthesize')"
      >
        {{ synthesizeLabel }}
      </button>

      <button
        type="button"
        class="fsm-toolbar__button fsm-toolbar__button--ghost"
        aria-label="Close FSM editor"
        title="Close"
        @click="emit('close')"
      >
        Close
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import type { FSMLocalDraftRecord } from "../io/projectIntegration";

type ToolbarMenu = "import" | "export" | "drafts" | null;
type ToolbarAction =
  | "import-json"
  | "import-project"
  | "export-json"
  | "export-csv"
  | "export-txt"
  | "export-circuit"
  | "export-png";

const props = withDefaults(
  defineProps<{
    canUndo?: boolean;
    canRedo?: boolean;
    unsaved?: boolean;
    saving?: boolean;
    synthDisabled?: boolean;
    synthTooltip?: string;
    synthesizeLabel?: string;
    hasSynthesisResult?: boolean;
    canExportCircuit?: boolean;
    canImportProject?: boolean;
    recentDrafts?: FSMLocalDraftRecord[];
    statusText?: string;
  }>(),
  {
    canUndo: false,
    canRedo: false,
    unsaved: false,
    saving: false,
    synthDisabled: false,
    synthTooltip: "",
    synthesizeLabel: "Synthesize",
    hasSynthesisResult: false,
    canExportCircuit: true,
    canImportProject: false,
    recentDrafts: () => [],
    statusText: "",
  },
);

const emit = defineEmits<{
  (event: "new"): void;
  (event: "undo"): void;
  (event: "redo"): void;
  (event: "fit"): void;
  (event: "save"): void;
  (event: "synthesize"): void;
  (event: "close"): void;
  (event: "action", action: ToolbarAction): void;
  (event: "load-draft", draftKey: string): void;
}>();

const openMenu = ref<ToolbarMenu>(null);

const statusLabel = computed(() => {
  if (props.statusText.trim()) {
    return props.statusText.trim();
  }

  if (props.saving) {
    return "Saving";
  }

  return props.unsaved ? "Unsaved" : "Saved";
});

function closeMenus() {
  openMenu.value = null;
}

function toggleMenu(menu: ToolbarMenu) {
  openMenu.value = openMenu.value === menu ? null : menu;
}

function handleOutsidePointerDown(event: MouseEvent) {
  if (!(event.target instanceof HTMLElement)) {
    closeMenus();
    return;
  }

  if (!event.target.closest(".fsm-toolbar__menu-shell")) {
    closeMenus();
  }
}

function handleMenuAction(action: ToolbarAction) {
  closeMenus();
  emit("action", action);
}

function handleDraftSelection(draftKey: string) {
  closeMenus();
  emit("load-draft", draftKey);
}

function formatDraftTime(timestamp: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return timestamp;
  }
}

onMounted(() => {
  document.addEventListener("mousedown", handleOutsidePointerDown);
});

onBeforeUnmount(() => {
  document.removeEventListener("mousedown", handleOutsidePointerDown);
});
</script>

<style scoped>
.fsm-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.9rem 1.1rem;
  border-bottom: 1px solid var(--fsm-toolbar-border, rgba(255, 255, 255, 0.14));
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.05), transparent 60%),
    var(--fsm-toolbar-bg, var(--bg-navbar, #454545));
  color: var(--fsm-toolbar-text, var(--text-lite, #ffffff));
}

.fsm-toolbar__group {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.fsm-toolbar__group--actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.fsm-toolbar__icon-shell {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.9rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  flex-shrink: 0;
}

.fsm-toolbar__icon-shell svg {
  width: 1.45rem;
  height: 1.45rem;
}

.fsm-toolbar__identity-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fsm-toolbar__eyebrow {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.7;
}

.fsm-toolbar__title {
  margin: 0;
  font-size: 1.08rem;
  line-height: 1.1;
}

.fsm-toolbar__status-badge {
  border-radius: 999px;
  padding: 0.34rem 0.7rem;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
}

.fsm-toolbar__status-badge.is-unsaved {
  background: rgba(245, 158, 11, 0.18);
  color: #fbbf24;
}

.fsm-toolbar__status-badge.is-saving {
  background: rgba(59, 130, 246, 0.18);
  color: #93c5fd;
}

.fsm-toolbar__status-badge.is-saved {
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
}

.fsm-toolbar__button {
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  padding: 0.52rem 0.92rem;
  font-size: 0.84rem;
  font-weight: 700;
  line-height: 1;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    transform 0.16s ease;
}

.fsm-toolbar__button:hover:not(:disabled),
.fsm-toolbar__button:focus-visible:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.28);
  outline: none;
}

.fsm-toolbar__button:active:not(:disabled) {
  transform: translateY(1px);
}

.fsm-toolbar__button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fsm-toolbar__button--primary {
  background: var(--bg-toggle-btn-primary, #42b983);
  border-color: transparent;
  color: var(--text-lite, #ffffff);
}

.fsm-toolbar__button--primary:hover:not(:disabled),
.fsm-toolbar__button--primary:focus-visible:not(:disabled) {
  background: var(--primary-btn-hov, #3ca877);
}

.fsm-toolbar__button--ghost {
  background: transparent;
}

.fsm-toolbar__menu-shell {
  position: relative;
}

.fsm-toolbar__menu {
  position: absolute;
  top: calc(100% + 0.55rem);
  right: 0;
  min-width: 15rem;
  padding: 0.45rem;
  border-radius: 1rem;
  border: 0.5px solid var(--br-primary, rgba(255, 255, 255, 0.18));
  background: var(--bg-primary-moz, rgba(47, 47, 47, 0.92));
  background-color: var(--bg-primary-chr, rgba(47, 47, 47, 0.75));
  backdrop-filter: blur(10px);
  box-shadow: 0 1.25rem 2.5rem rgba(15, 23, 42, 0.28);
  z-index: 8;
}

.fsm-toolbar__menu-item {
  width: 100%;
  border: none;
  border-radius: 0.8rem;
  background: transparent;
  color: var(--text-panel, #ffffff);
  text-align: left;
  padding: 0.7rem 0.82rem;
  font-size: 0.86rem;
  font-weight: 600;
}

.fsm-toolbar__menu-item:hover:not(:disabled),
.fsm-toolbar__menu-item:focus-visible:not(:disabled) {
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

.fsm-toolbar__menu-item:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.fsm-toolbar__menu-item--draft {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.fsm-toolbar__menu-item--draft span {
  font-size: 0.74rem;
  opacity: 0.72;
}

@media (max-width: 1120px) {
  .fsm-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .fsm-toolbar__group--actions {
    justify-content: flex-start;
  }
}
</style>
