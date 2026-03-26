<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fsm-editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="FSM synthesizer editor"
      @keydown.esc="requestClose"
    >
      <div class="fsm-editor-overlay__backdrop" @click="requestClose" />

      <section class="fsm-editor">
        <FSMToolbar
          :can-undo="history.canUndo"
          :can-redo="history.canRedo"
          :unsaved="unsaved"
          :saving="saving"
          :synth-disabled="!validation?.isValid || synthesisBusy"
          :synth-tooltip="synthesizeTooltip"
          :synthesize-label="synthesisBusy ? 'Synthesizing...' : 'Synthesize'"
          :has-synthesis-result="Boolean(synthesisResult)"
          :can-export-circuit="true"
          :can-import-project="Boolean(projectData)"
          :recent-drafts="recentDrafts"
          :status-text="toolbarStatusText"
          @new="handleNewGraph"
          @undo="handleUndo"
          @redo="handleRedo"
          @fit="handleFit"
          @save="handleSave"
          @synthesize="handleSynthesize"
          @close="requestClose"
          @action="handleToolbarAction"
          @load-draft="handleLoadDraft"
        />

        <div v-if="!isDesktop" class="fsm-editor__mobile-blocker">
          <div class="fsm-editor__mobile-card">
            <h2>FSM editor requires a desktop browser</h2>
            <p>
              Resize the window wider than 768px to edit and synthesize Moore machines inside the
              simulator.
            </p>
            <button type="button" class="fsm-editor__mobile-close" @click="requestClose">
              Close
            </button>
          </div>
        </div>

        <template v-else>
          <div class="fsm-editor__status-strip">
            <p v-if="!authStore.getIsLoggedIn" class="fsm-editor__banner fsm-editor__banner--warning">
              Sign in to save FSMs permanently. Local drafts will be stored in this browser.
            </p>
            <p
              v-else-if="autosaveStatus.storage === 'remote' && autosaveStatus.lastSavedAt"
              class="fsm-editor__banner"
            >
              Auto-saved to project at {{ formatTimestamp(autosaveStatus.lastSavedAt) }}.
            </p>
            <p
              v-else-if="autosaveStatus.storage === 'local' && autosaveStatus.lastSavedAt"
              class="fsm-editor__banner"
            >
              Auto-saved locally at {{ formatTimestamp(autosaveStatus.lastSavedAt) }}.
            </p>
          </div>

          <div class="fsm-editor__workspace">
            <main class="fsm-editor__canvas-shell">
              <FSMCanvas
                ref="canvasRef"
                :graph="graph"
                :history="history"
                :graph-version="graphVersion"
                :grid-enabled="gridEnabled"
                :snap-to-grid="snapToGrid"
                @graph-change="handleCanvasGraphChange"
                @selection-change="handleSelectionChange"
                @open-context-menu="openContextMenu"
                @update:grid-enabled="gridEnabled = $event"
                @update:snap-to-grid="snapToGrid = $event"
              />

              <FSMValidationBar
                :validation="validation"
                :busy="synthesisBusy"
                :disabled="synthesisBusy"
                :disabled-reason="synthesizeTooltip"
                @synthesize="handleSynthesize"
              />
            </main>

            <FSMSidePanel
              v-model:active-tab="activeSidePanelTab"
              v-model:collapsed="sidePanelCollapsed"
              :result="synthesisResult"
            />
          </div>

          <div
            v-if="contextMenu.visible"
            class="fsm-editor__context-menu"
            :style="contextMenuStyle"
            role="menu"
            :aria-label="contextMenuAriaLabel"
          >
            <button
              v-for="item in contextMenuItems"
              :key="item.key"
              type="button"
              class="fsm-editor__context-menu-item"
              role="menuitem"
              :disabled="item.disabled"
              @click="handleContextMenuAction(item.key)"
            >
              {{ item.label }}
            </button>
          </div>

          <div class="fsm-editor__toast-stack" aria-live="polite">
            <article
              v-for="toast in toasts"
              :key="toast.id"
              class="fsm-editor__toast"
              :class="`is-${toast.type}`"
            >
              <strong>{{ toast.title }}</strong>
              <p>{{ toast.message }}</p>
            </article>
          </div>
        </template>

        <input
          ref="jsonImportInputRef"
          type="file"
          accept=".json,application/json"
          class="fsm-editor__hidden-input"
          @change="handleJsonImportSelection"
        />
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";

import { useAuthStore } from "#/store/authStore";
import { useProjectStore } from "#/store/projectStore";

import FSMCanvas from "./FSMCanvas.vue";
import FSMSidePanel from "./FSMSidePanel.vue";
import FSMToolbar from "./FSMToolbar.vue";
import FSMValidationBar from "./FSMValidationBar.vue";
import FSMGraph, { FSMGraphSnapshot } from "../core/FSMGraph";
import FSMHistory from "../core/FSMHistory";
import {
  downloadBooleanExpressionsText,
  downloadCircuitVerseProjectExport,
  downloadFSMCanvasPng,
  downloadFSMJsonExport,
  downloadTruthTableCsv,
} from "../io/fsmExporter";
import { importFSMFromFile, type FSMImporterError } from "../io/fsmImporter";
import {
  FSMProjectAutosave,
  listLocalFSMDrafts,
  loadFSMForProject,
  loadLocalFSMDraft,
  saveFSMToProject,
  type FSMAutosaveStatus,
  type FSMLocalDraftRecord,
  type FSMProjectContext,
} from "../io/projectIntegration";
import {
  synthesizeMooreMachine,
  validateMooreMachine,
  type MooreSynthesisResult,
  type MooreSynthesisValidationResult,
} from "../synthesis/mooreSynthesizer";
import buildCircuitFromMooreSynthesis from "../synthesis/circuitBuilder";

type CanvasExpose = {
  fitToScreen: () => void;
  refresh: () => void;
  undo: () => void;
  redo: () => void;
  clearSelection: () => void;
  openStateEditor: (stateId: string) => void;
  openTransitionEditor: (transitionId: string) => void;
  getSvgElement: () => SVGSVGElement | null;
  getContainerElement: () => HTMLElement | null;
};

type ToastType = "success" | "error" | "info" | "warning";

type ToastMessage = {
  id: number;
  type: ToastType;
  title: string;
  message: string;
};

type ContextTargetType = "canvas" | "state" | "transition";

type ContextMenuState = {
  visible: boolean;
  x: number;
  y: number;
  targetType: ContextTargetType;
  targetId: string | null;
};

type ContextActionKey =
  | "canvas-add-state"
  | "canvas-fit"
  | "canvas-toggle-grid"
  | "canvas-toggle-snap"
  | "state-rename"
  | "state-set-initial"
  | "state-toggle-final"
  | "state-delete"
  | "transition-edit"
  | "transition-delete";

type ContextActionDescriptor = {
  key: ContextActionKey;
  label: string;
  disabled?: boolean;
};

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
    modelValue: boolean;
    initialGraph?: FSMGraph | FSMGraphSnapshot | null;
    projectData?: unknown;
    projectContext?: FSMProjectContext;
    placeCircuitOnSynthesize?: boolean;
    closeOnSynthesize?: boolean;
    autoRestoreOnOpen?: boolean;
    generateCircuitProjectData?: (() => Promise<string | Record<string, unknown>>) | null;
  }>(),
  {
    initialGraph: null,
    projectData: null,
    projectContext: () => ({}),
    placeCircuitOnSynthesize: true,
    closeOnSynthesize: true,
    autoRestoreOnOpen: true,
    generateCircuitProjectData: null,
  },
);

const emit = defineEmits<{
  (event: "update:modelValue", value: boolean): void;
  (event: "close"): void;
  (event: "save", payload: { storage: "remote" | "local"; draftKey?: string }): void;
  (event: "synthesize-complete", payload: { result: MooreSynthesisResult }): void;
}>();

const authStore = useAuthStore();
const projectStore = useProjectStore();

const graph = new FSMGraph({ machineType: "moore" });
const history = new FSMHistory({
  graph,
  initialLabel: "Initial FSM",
});

const canvasRef = ref<CanvasExpose | null>(null);
const jsonImportInputRef = ref<HTMLInputElement | null>(null);

const graphVersion = ref(0);
const gridEnabled = ref(true);
const snapToGrid = ref(false);
const saving = ref(false);
const unsaved = ref(false);
const synthesisBusy = ref(false);
const activeSidePanelTab = ref<"encoding" | "transition" | "expressions" | "preview">("encoding");
const sidePanelCollapsed = ref(false);
const recentDrafts = ref<FSMLocalDraftRecord[]>([]);
const toasts = ref<ToastMessage[]>([]);
const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const contextMenu = reactive<ContextMenuState>({
  visible: false,
  x: 0,
  y: 0,
  targetType: "canvas",
  targetId: null,
});
const autosaveStatus = ref<FSMAutosaveStatus>({
  active: false,
  dirty: false,
  saving: false,
  lastSavedAt: null,
  storage: null,
  draftKey: null,
  error: null,
});
const lastPersistedSnapshotKey = ref("");
const lastAutosaveErrorMessage = ref<string | null>(null);

let toastIdCounter = 0;
let autosaveManager: FSMProjectAutosave | null = null;
let restoreAttemptedForOpenSession = false;

const isDesktop = computed(() => viewportWidth.value >= 768);

const validation = computed<MooreSynthesisValidationResult | null>(() => {
  if (graphVersion.value < 0) {
    return null;
  }

  return validateMooreMachine(graph);
});

const synthesisResult = computed<MooreSynthesisResult | null>(() => {
  if (!validation.value?.isValid) {
    return null;
  }

  try {
    return synthesizeMooreMachine(graph);
  } catch {
    return null;
  }
});

const synthesizeTooltip = computed(() => {
  if (synthesisBusy.value) {
    return "Synthesis is already running.";
  }

  if (validation.value?.isValid) {
    return "";
  }

  return validation.value?.errors[0]?.message ?? "Resolve the validation issues before synthesis.";
});

const toolbarStatusText = computed(() => {
  if (saving.value || autosaveStatus.value.saving) {
    return "Saving";
  }

  if (unsaved.value || autosaveStatus.value.dirty) {
    return "Unsaved";
  }

  if (autosaveStatus.value.lastSavedAt) {
    return autosaveStatus.value.storage === "remote" ? "Saved to Project" : "Saved Locally";
  }

  return "Saved";
});

const contextMenuStyle = computed(() => ({
  left: `${contextMenu.x}px`,
  top: `${contextMenu.y}px`,
}));

const contextMenuAriaLabel = computed(() => {
  if (contextMenu.targetType === "state") {
    return "State actions";
  }

  if (contextMenu.targetType === "transition") {
    return "Transition actions";
  }

  return "Canvas actions";
});

const contextMenuItems = computed<ContextActionDescriptor[]>(() => {
  if (contextMenu.targetType === "state" && contextMenu.targetId) {
    const state = graph.getState(contextMenu.targetId);

    return [
      {
        key: "state-rename",
        label: "Rename",
        disabled: !state,
      },
      {
        key: "state-set-initial",
        label: state?.isInitial ? "Clear Initial" : "Set Initial",
        disabled: !state,
      },
      {
        key: "state-toggle-final",
        label: state?.isFinal ? "Clear Final" : "Set Final",
        disabled: !state,
      },
      {
        key: "state-delete",
        label: "Delete",
        disabled: !state,
      },
    ];
  }

  if (contextMenu.targetType === "transition" && contextMenu.targetId) {
    return [
      {
        key: "transition-edit",
        label: "Edit Label",
      },
      {
        key: "transition-delete",
        label: "Delete",
      },
    ];
  }

  return [
    {
      key: "canvas-add-state",
      label: "Add State",
    },
    {
      key: "canvas-fit",
      label: "Fit to Screen",
    },
    {
      key: "canvas-toggle-grid",
      label: gridEnabled.value ? "Hide Grid" : "Show Grid",
    },
    {
      key: "canvas-toggle-snap",
      label: snapToGrid.value ? "Disable Snap" : "Enable Snap",
    },
  ];
});

function createSnapshotFromInitialSource(source: FSMGraph | FSMGraphSnapshot | null | undefined) {
  if (!source) {
    return new FSMGraph({ machineType: "moore" }).toSnapshot();
  }

  return source instanceof FSMGraph ? source.toSnapshot() : source;
}

function cloneSnapshot(snapshot: FSMGraphSnapshot) {
  if (typeof structuredClone === "function") {
    return structuredClone(snapshot);
  }

  return JSON.parse(JSON.stringify(snapshot)) as FSMGraphSnapshot;
}

function createSnapshotComparisonKey(snapshot: FSMGraphSnapshot) {
  const comparableSnapshot = cloneSnapshot(snapshot);
  const comparableMetadata = {
    ...comparableSnapshot.metadata,
  } as Record<string, unknown>;
  delete comparableMetadata.updatedAt;
  comparableSnapshot.metadata = comparableMetadata as FSMGraphSnapshot["metadata"];
  return JSON.stringify(comparableSnapshot);
}

function getCurrentSnapshotComparisonKey() {
  return createSnapshotComparisonKey(graph.toSnapshot());
}

function pushToast(type: ToastType, title: string, message: string) {
  toastIdCounter += 1;
  const id = toastIdCounter;
  toasts.value = [...toasts.value, { id, type, title, message }];

  window.setTimeout(() => {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }, 4200);
}

function refreshRecentDrafts() {
  recentDrafts.value = listLocalFSMDrafts({
    localStorageImpl: props.projectContext.localStorageImpl,
    limit: 5,
  });
}

function updateViewportWidth() {
  viewportWidth.value = typeof window !== "undefined" ? window.innerWidth : 1280;
}

function closeContextMenu() {
  contextMenu.visible = false;
  contextMenu.targetId = null;
}

function requestClose() {
  closeContextMenu();
  emit("update:modelValue", false);
  emit("close");
}

function syncDirtyState() {
  const isDirty = getCurrentSnapshotComparisonKey() !== lastPersistedSnapshotKey.value;
  unsaved.value = isDirty;
  autosaveManager?.markDirty(isDirty);
  return isDirty;
}

function markPersisted(
  storage: "remote" | "local" | null = null,
  savedAt: string | null = null,
  draftKey?: string,
  snapshot: FSMGraph | FSMGraphSnapshot | null = graph,
) {
  const nextSnapshot =
    snapshot instanceof FSMGraph ? snapshot.toSnapshot() : snapshot ?? graph.toSnapshot();
  lastPersistedSnapshotKey.value = createSnapshotComparisonKey(nextSnapshot);
  unsaved.value = false;
  autosaveManager?.markDirty(false);
  autosaveStatus.value = {
    ...autosaveStatus.value,
    dirty: false,
    saving: false,
    storage,
    lastSavedAt: savedAt,
    draftKey: draftKey ?? autosaveStatus.value.draftKey,
    error: null,
  };
}

function bumpGraphVersion() {
  graphVersion.value += 1;
}

function resetGraph(snapshot?: FSMGraphSnapshot, label = "Initial FSM") {
  const nextSnapshot = snapshot ?? new FSMGraph({ machineType: "moore" }).toSnapshot();
  graph.replaceWithSnapshot(nextSnapshot);
  history.reset({
    snapshot: nextSnapshot,
    label,
  });
  bumpGraphVersion();
  markPersisted(null, null, autosaveStatus.value.draftKey ?? undefined, nextSnapshot);
  nextTick(() => {
    canvasRef.value?.refresh();
    canvasRef.value?.fitToScreen();
  });
}

function executeGraphMutation(label: string, mutator: (fsm: FSMGraph) => void) {
  history.execute(label, mutator);
  bumpGraphVersion();
  syncDirtyState();
}

async function ensureInitialGraphLoaded() {
  if (restoreAttemptedForOpenSession) {
    return;
  }

  restoreAttemptedForOpenSession = true;

  const initialSnapshot = createSnapshotFromInitialSource(props.initialGraph);

  if (initialSnapshot.states.length > 0 || initialSnapshot.transitions.length > 0) {
    resetGraph(initialSnapshot, "Loaded FSM");
    return;
  }

  if (!props.autoRestoreOnOpen) {
    resetGraph(initialSnapshot, "Initial FSM");
    return;
  }

  const restoreResult = loadFSMForProject({
    ...props.projectContext,
    projectData: props.projectData,
    projectName: projectStore.getProjectName,
    isLoggedIn: authStore.getIsLoggedIn,
  });

  if (restoreResult.graph) {
    resetGraph(restoreResult.graph.toSnapshot(), "Restored FSM");
    pushToast(
      restoreResult.source === "project" ? "success" : "info",
      "FSM Restored",
      restoreResult.warning ??
        (restoreResult.source === "project"
          ? "Loaded saved FSM metadata from the current project."
          : "Loaded the latest local FSM draft."),
    );
    refreshRecentDrafts();
    return;
  }

  resetGraph(initialSnapshot, "Initial FSM");
  refreshRecentDrafts();
}

function setupAutosave() {
  autosaveManager?.stop();
  autosaveManager = new FSMProjectAutosave({
    ...props.projectContext,
    isLoggedIn: authStore.getIsLoggedIn,
    projectId:
      props.projectContext.projectId ??
      ((globalThis as typeof globalThis & { logixProjectId?: string | number }).logixProjectId ?? null),
    projectName: projectStore.getProjectName,
    getSource: () => graph,
    onStatusChange: (status) => {
      autosaveStatus.value = status;
      refreshRecentDrafts();

      if (!status.error && status.lastSavedAt && !status.dirty) {
        lastAutosaveErrorMessage.value = null;
        lastPersistedSnapshotKey.value = getCurrentSnapshotComparisonKey();
        unsaved.value = false;
        return;
      }

      unsaved.value = status.dirty || getCurrentSnapshotComparisonKey() !== lastPersistedSnapshotKey.value;

      if (status.error && status.error.message !== lastAutosaveErrorMessage.value) {
        lastAutosaveErrorMessage.value = status.error.message;
        pushToast("error", "Auto-save failed", status.error.message);
      }

      if (!status.error) {
        lastAutosaveErrorMessage.value = null;
      }
    },
  });
  autosaveManager.start();
}

async function handleSave() {
  try {
    saving.value = true;
    const result = await saveFSMToProject(graph, {
      ...props.projectContext,
      isLoggedIn: authStore.getIsLoggedIn,
      projectName: projectStore.getProjectName,
    });

    markPersisted(result.storage, result.savedAt, result.draftKey, result.payload);
    refreshRecentDrafts();
    pushToast(
      result.storage === "remote" ? "success" : "info",
      result.storage === "remote" ? "FSM Saved" : "Draft Saved",
      result.warning ??
        (result.storage === "remote"
          ? "The FSM was saved to the active project."
          : "The FSM was saved to a local browser draft."),
    );
    emit("save", {
      storage: result.storage,
      draftKey: result.draftKey,
    });
  } catch (error) {
    pushToast(
      "error",
      "Save Failed",
      error instanceof Error ? error.message : "The FSM could not be saved.",
    );
  } finally {
    saving.value = false;
  }
}

function handleFit() {
  canvasRef.value?.fitToScreen();
}

function handleUndo() {
  canvasRef.value?.undo();
}

function handleRedo() {
  canvasRef.value?.redo();
}

async function handleNewGraph() {
  if ((unsaved.value || graph.stateCount > 0 || graph.transitionCount > 0) && !window.confirm(
    "Discard the current FSM and start a new one?",
  )) {
    return;
  }

  closeContextMenu();
  resetGraph(new FSMGraph({ machineType: "moore" }).toSnapshot(), "New FSM");
  refreshRecentDrafts();
  pushToast("info", "New FSM", "Started a fresh Moore machine workspace.");
}

async function handleJsonImportSelection(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  if (!file) {
    return;
  }

  try {
    const importedGraph = await importFSMFromFile(file);
    resetGraph(importedGraph.toSnapshot(), "Imported FSM JSON");
    pushToast("success", "Import Complete", `Loaded FSM from ${file.name}.`);
    refreshRecentDrafts();
  } catch (error) {
    const importerError = error as FSMImporterError;
    const message =
      importerError?.issues?.[0]?.message ??
      (error instanceof Error ? error.message : "The JSON file could not be imported.");
    pushToast("error", "Import Failed", message);
  } finally {
    input.value = "";
  }
}

async function handleImportFromProject() {
  if (!props.projectData) {
    pushToast(
      "warning",
      "Project Import Unavailable",
      "No project metadata was provided to the FSM editor yet.",
    );
    return;
  }

  const restoreResult = loadFSMForProject({
    ...props.projectContext,
    projectData: props.projectData,
    projectName: projectStore.getProjectName,
    isLoggedIn: authStore.getIsLoggedIn,
  });

  if (!restoreResult.graph) {
    pushToast(
      "warning",
      "Nothing to Import",
      restoreResult.warning ??
        "The current project does not expose embedded FSM metadata yet.",
    );
    return;
  }

  resetGraph(restoreResult.graph.toSnapshot(), "Imported from project");
  pushToast(
    restoreResult.source === "project" ? "success" : "info",
    "Project FSM Imported",
    restoreResult.warning ??
      "Loaded the FSM metadata associated with the current project.",
  );
}

async function handleLoadDraft(draftKey: string) {
  const loadedDraft = loadLocalFSMDraft(draftKey, {
    localStorageImpl: props.projectContext.localStorageImpl,
  });

  if (!loadedDraft) {
    pushToast("error", "Draft Missing", "The selected local FSM draft could not be found.");
    refreshRecentDrafts();
    return;
  }

  resetGraph(loadedDraft.graph.toSnapshot(), "Loaded local draft");
  autosaveStatus.value = {
    ...autosaveStatus.value,
    draftKey: draftKey,
  };
  pushToast("success", "Draft Loaded", `Restored ${loadedDraft.record.title}.`);
}

async function handleToolbarAction(action: ToolbarAction) {
  try {
    if (action === "import-json") {
      jsonImportInputRef.value?.click();
      return;
    }

    if (action === "import-project") {
      await handleImportFromProject();
      return;
    }

    if (action === "export-json") {
      downloadFSMJsonExport(graph);
      pushToast("success", "Exported", "FSM JSON has been downloaded.");
      return;
    }

    if (action === "export-csv") {
      if (!synthesisResult.value) {
        pushToast("warning", "Export Unavailable", "Run synthesis on a valid FSM first.");
        return;
      }

      downloadTruthTableCsv(synthesisResult.value, { includeOutputColumns: true });
      pushToast("success", "Exported", "Truth table CSV has been downloaded.");
      return;
    }

    if (action === "export-txt") {
      if (!synthesisResult.value) {
        pushToast("warning", "Export Unavailable", "Run synthesis on a valid FSM first.");
        return;
      }

      downloadBooleanExpressionsText(synthesisResult.value, {
        fileName: "fsm_boolean_expressions.txt",
      });
      pushToast("success", "Exported", "Boolean expressions TXT has been downloaded.");
      return;
    }

    if (action === "export-circuit") {
      const generateProjectData =
        props.generateCircuitProjectData ??
        (async () => {
          const saveModule = await import("../../simulator/src/data/save");
          return saveModule.generateSaveData(projectStore.getProjectName, false);
        });

      await downloadCircuitVerseProjectExport({
        fileName: `${projectStore.getProjectName || "fsm_synthesized_circuit"}.cv`,
        projectName: projectStore.getProjectName,
        generateProjectData,
      });
      pushToast("success", "Exported", "CircuitVerse project file has been downloaded.");
      return;
    }

    if (action === "export-png") {
      const svg = canvasRef.value?.getSvgElement() ?? null;

      if (!svg) {
        pushToast("error", "Export Failed", "The FSM drawing surface is not available.");
        return;
      }

      await downloadFSMCanvasPng({
        svg,
        fileName: "fsm_canvas.png",
        backgroundColor: "#ffffff",
      });
      pushToast("success", "Exported", "FSM canvas PNG has been downloaded.");
    }
  } catch (error) {
    pushToast(
      "error",
      "Export Failed",
      error instanceof Error ? error.message : "The requested export could not be completed.",
    );
  }
}

async function handleSynthesize() {
  if (!validation.value?.isValid || !synthesisResult.value || synthesisBusy.value) {
    return;
  }

  try {
    synthesisBusy.value = true;
    activeSidePanelTab.value = "preview";
    sidePanelCollapsed.value = false;

    if (props.placeCircuitOnSynthesize) {
      buildCircuitFromMooreSynthesis(synthesisResult.value, {
        announce: false,
      });
    }

    pushToast(
      "success",
      "Synthesis Complete",
      props.placeCircuitOnSynthesize
        ? "The synthesized circuit was placed on the simulator canvas."
        : "The Moore machine was synthesized successfully.",
    );
    emit("synthesize-complete", { result: synthesisResult.value });

    if (props.closeOnSynthesize && props.placeCircuitOnSynthesize) {
      requestClose();
    }
  } catch (error) {
    pushToast(
      "error",
      "Synthesis Failed",
      error instanceof Error ? error.message : "The circuit could not be generated.",
    );
  } finally {
    synthesisBusy.value = false;
  }
}

function handleSelectionChange(payload: { stateIds: string[]; transitionIds: string[] }) {
  void payload;
  closeContextMenu();
}

function handleCanvasGraphChange() {
  bumpGraphVersion();
  syncDirtyState();
  refreshRecentDrafts();
}

function openContextMenu(payload: {
  x: number;
  y: number;
  targetType: ContextTargetType;
  targetId?: string;
}) {
  contextMenu.visible = true;
  contextMenu.x = payload.x;
  contextMenu.y = payload.y;
  contextMenu.targetType = payload.targetType;
  contextMenu.targetId = payload.targetId ?? null;
}

function handleContextMenuAction(action: ContextActionKey) {
  const targetId = contextMenu.targetId;
  closeContextMenu();

  if (action === "canvas-add-state") {
    const { result: nextState } = history.execute("Add state", (fsm) =>
      fsm.createState({
        x: 0,
        y: 0,
        output: "0",
      }),
    );
    bumpGraphVersion();
    syncDirtyState();
    nextTick(() => {
      canvasRef.value?.fitToScreen();
      canvasRef.value?.openStateEditor(nextState.id);
    });
    return;
  }

  if (action === "canvas-fit") {
    canvasRef.value?.fitToScreen();
    return;
  }

  if (action === "canvas-toggle-grid") {
    gridEnabled.value = !gridEnabled.value;
    return;
  }

  if (action === "canvas-toggle-snap") {
    snapToGrid.value = !snapToGrid.value;
    return;
  }

  if (!targetId) {
    return;
  }

  if (action === "state-rename") {
    canvasRef.value?.openStateEditor(targetId);
    return;
  }

  if (action === "state-set-initial") {
    const state = graph.getState(targetId);

    if (!state) {
      return;
    }

    executeGraphMutation(state.isInitial ? "Clear initial state" : "Set initial state", (fsm) => {
      fsm.setInitialState(state.isInitial ? null : targetId);
    });
    return;
  }

  if (action === "state-toggle-final") {
    const state = graph.getState(targetId);

    if (!state) {
      return;
    }

    executeGraphMutation(state.isFinal ? "Clear final state" : "Set final state", (fsm) => {
      fsm.updateState(targetId, {
        isFinal: !state.isFinal,
      });
    });
    return;
  }

  if (action === "state-delete") {
    executeGraphMutation("Delete state", (fsm) => {
      fsm.removeState(targetId);
    });
    return;
  }

  if (action === "transition-edit") {
    canvasRef.value?.openTransitionEditor(targetId);
    return;
  }

  if (action === "transition-delete") {
    executeGraphMutation("Delete transition", (fsm) => {
      fsm.removeTransition(targetId);
    });
  }
}

function handleGlobalPointerDown(event: MouseEvent) {
  if (!(event.target instanceof HTMLElement)) {
    closeContextMenu();
    return;
  }

  if (!event.target.closest(".fsm-editor__context-menu")) {
    closeContextMenu();
  }
}

function formatTimestamp(timestamp: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      day: "numeric",
    }).format(new Date(timestamp));
  } catch {
    return timestamp;
  }
}

watch(
  () => props.modelValue,
  async (isOpen) => {
    if (!isOpen) {
      autosaveManager?.stop();
      return;
    }

    updateViewportWidth();
    refreshRecentDrafts();
    await ensureInitialGraphLoaded();
    setupAutosave();
    nextTick(() => {
      canvasRef.value?.fitToScreen();
    });
  },
  { immediate: true },
);

watch(
  () => props.initialGraph,
  (nextGraph) => {
    if (!props.modelValue) {
      restoreAttemptedForOpenSession = false;
      resetGraph(createSnapshotFromInitialSource(nextGraph), "Loaded FSM");
    }
  },
);

onMounted(() => {
  window.addEventListener("resize", updateViewportWidth);
  document.addEventListener("mousedown", handleGlobalPointerDown);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", updateViewportWidth);
  document.removeEventListener("mousedown", handleGlobalPointerDown);
  autosaveManager?.stop();
});

defineExpose({
  open: () => emit("update:modelValue", true),
  close: requestClose,
  save: handleSave,
  synthesize: handleSynthesize,
  reset: () => resetGraph(createSnapshotFromInitialSource(props.initialGraph), "Reset FSM"),
  getGraphSnapshot: () => graph.toSnapshot(),
});
</script>

<style scoped>
.fsm-editor-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
}

.fsm-editor-overlay__backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.56);
  backdrop-filter: blur(6px);
}

.fsm-editor {
  --fsm-editor-bg: var(--bg-primary-moz, rgba(47, 47, 47, 0.94));
  --fsm-editor-panel: var(--bg-tabs, rgba(88, 88, 88, 0.65));
  --fsm-editor-border: var(--br-primary, rgba(255, 255, 255, 0.14));
  --fsm-editor-text: var(--text-panel, #ffffff);
  position: relative;
  width: min(96vw, 1820px);
  height: min(94vh, 1080px);
  display: flex;
  flex-direction: column;
  border-radius: 1.35rem;
  overflow: hidden;
  border: 0.5px solid var(--fsm-editor-border);
  background:
    radial-gradient(circle at top left, rgba(255, 255, 255, 0.08), transparent 24%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.03), transparent 20%),
    var(--fsm-editor-bg);
  color: var(--fsm-editor-text);
  box-shadow: 0 2rem 4rem rgba(15, 23, 42, 0.38);
}

.fsm-editor__status-strip {
  display: flex;
  align-items: center;
  min-height: 2.5rem;
  padding: 0.3rem 1.1rem 0;
}

.fsm-editor__banner {
  margin: 0;
  font-size: 0.84rem;
  opacity: 0.86;
}

.fsm-editor__banner--warning {
  color: #fbbf24;
}

.fsm-editor__workspace {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
}

.fsm-editor__canvas-shell {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  padding: 0.9rem;
  gap: 0.8rem;
}

.fsm-editor__mobile-blocker {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 2rem;
}

.fsm-editor__mobile-card {
  max-width: 26rem;
  border-radius: 1.2rem;
  padding: 1.5rem;
  background: rgba(15, 23, 42, 0.48);
  border: 1px solid rgba(255, 255, 255, 0.12);
  text-align: center;
}

.fsm-editor__mobile-card h2 {
  margin: 0 0 0.75rem;
}

.fsm-editor__mobile-card p {
  margin: 0;
  line-height: 1.55;
}

.fsm-editor__mobile-close {
  margin-top: 1rem;
  border: none;
  border-radius: 999px;
  background: var(--bg-toggle-btn-primary, #42b983);
  color: var(--text-lite, #ffffff);
  padding: 0.68rem 1rem;
  font-weight: 700;
}

.fsm-editor__context-menu {
  position: fixed;
  min-width: 12rem;
  padding: 0.4rem;
  border-radius: 0.95rem;
  border: 0.5px solid var(--br-primary, rgba(255, 255, 255, 0.18));
  background: var(--bg-primary-moz, rgba(47, 47, 47, 0.95));
  background-color: var(--bg-primary-chr, rgba(47, 47, 47, 0.8));
  backdrop-filter: blur(10px);
  box-shadow: 0 1.25rem 2.6rem rgba(15, 23, 42, 0.34);
  z-index: 30;
}

.fsm-editor__context-menu-item {
  width: 100%;
  border: none;
  border-radius: 0.75rem;
  background: transparent;
  color: var(--text-panel, #ffffff);
  text-align: left;
  padding: 0.66rem 0.78rem;
  font-size: 0.85rem;
  font-weight: 600;
}

.fsm-editor__context-menu-item:hover:not(:disabled),
.fsm-editor__context-menu-item:focus-visible:not(:disabled) {
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

.fsm-editor__context-menu-item:disabled {
  opacity: 0.4;
}

.fsm-editor__toast-stack {
  position: absolute;
  right: 1.1rem;
  bottom: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  max-width: min(24rem, calc(100vw - 2rem));
  z-index: 25;
}

.fsm-editor__toast {
  border-radius: 1rem;
  padding: 0.8rem 0.95rem;
  background: rgba(15, 23, 42, 0.92);
  color: #ffffff;
  box-shadow: 0 1rem 2rem rgba(15, 23, 42, 0.28);
}

.fsm-editor__toast strong {
  display: block;
  margin-bottom: 0.2rem;
}

.fsm-editor__toast p {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.45;
  opacity: 0.84;
}

.fsm-editor__toast.is-success {
  border-left: 4px solid #34d399;
}

.fsm-editor__toast.is-error {
  border-left: 4px solid #f87171;
}

.fsm-editor__toast.is-warning {
  border-left: 4px solid #fbbf24;
}

.fsm-editor__toast.is-info {
  border-left: 4px solid #60a5fa;
}

.fsm-editor__hidden-input {
  display: none;
}

@media (max-width: 1120px) {
  .fsm-editor {
    width: 100vw;
    height: 100vh;
    border-radius: 0;
  }
}
</style>
