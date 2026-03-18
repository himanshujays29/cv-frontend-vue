<template>
  <div id="fsm-editor-tab" class="fsm-editor-shell" style="display: none">
    <header class="fsm-editor-header">
      <div class="fsm-editor-header__title">
        <p class="fsm-editor-header__eyebrow">Finite State Machine</p>
        <h2>FSM to Circuit Synthesizer</h2>
        <span class="fsm-editor-header__subtitle">
          Model states visually, inspect logic live, then synthesize the exact CircuitVerse circuit.
        </span>
      </div>

      <div class="fsm-editor-header__status">
        <div :class="['fsm-pill', validationTone]">
          <i :class="validationIcon"></i>
          <span>{{ validationLabel }}</span>
        </div>
        <button class="fsm-ghost-btn" title="Save FSM as JSON" @click="saveFSM">
          <i class="fas fa-save"></i>
          Save JSON
        </button>
        <button class="fsm-close-btn" title="Exit FSM editor" @click="exitFSMEditor">
          <i class="fas fa-times"></i>
        </button>
      </div>
    </header>

    <div class="fsm-editor-body">
      <FSMToolRail
        :tool="tool"
        :can-undo="fsmStore.canUndo"
        :can-redo="fsmStore.canRedo"
        :has-selection="Boolean(fsmStore.selectedStateId || fsmStore.selectedTransitionId)"
        :stats="toolRailStats"
        @set-tool="setTool"
        @undo="performUndo"
        @redo="performRedo"
        @delete-selected="deleteSelected"
        @clear="clearCanvas"
        @synthesize="synthesizeCircuit"
      />

      <section class="fsm-stage">
        <div class="fsm-stage__topbar">
          <div class="fsm-stage__hint">
            <i class="fas fa-lightbulb"></i>
            <span>{{ stageHint }}</span>
          </div>
          <div class="fsm-stage__counts">
            <span>{{ fsmStore.currentFSM?.states.length || 0 }} states</span>
            <span>{{ fsmStore.currentFSM?.transitions.length || 0 }} transitions</span>
          </div>
        </div>

        <div class="fsm-stage__canvas-shell">
          <canvas
            ref="fsmCanvas"
            class="fsm-stage__canvas"
            @mousedown="handleMouseDown"
            @mousemove="handleMouseMove"
            @mouseup="handleMouseUp"
            @mouseleave="handleMouseUp"
            @dblclick="handleDoubleClick"
          ></canvas>

          <div
            v-if="!fsmStore.currentFSM || fsmStore.currentFSM.states.length === 0"
            class="fsm-empty-state"
          >
            <div class="fsm-empty-state__icon">
              <i class="fas fa-project-diagram"></i>
            </div>
            <h3>Start With A Sketch</h3>
            <p>
              Use the left rail to place states, connect them with transitions, then
              synthesize the machine into a digital circuit.
            </p>
          </div>

          <Transition name="fsm-toast">
            <div v-if="toast.visible" :class="['fsm-toast', toast.type]">
              <i :class="toastIcon"></i>
              <span>{{ toast.message }}</span>
            </div>
          </Transition>
        </div>
      </section>

      <aside class="fsm-inspector">
        <section class="fsm-card">
          <div class="fsm-card__header">
            <div>
              <p class="fsm-card__eyebrow">Machine</p>
              <h3>Setup</h3>
            </div>
            <button class="fsm-inline-btn" @click="applyMachineSettings">Apply</button>
          </div>

          <label class="fsm-field">
            <span>Name</span>
            <input v-model="nameDraft" type="text" @blur="applyMachineSettings" />
          </label>

          <div class="fsm-field-grid">
            <label class="fsm-field">
              <span>Type</span>
              <select v-model="fsmType">
                <option value="MOORE">Moore</option>
                <option value="MEALY">Mealy</option>
              </select>
            </label>

            <label class="fsm-field">
              <span>Encoding</span>
              <select v-model="encoding">
                <option value="BINARY">Binary</option>
                <option value="GRAY">Gray</option>
                <option value="ONE_HOT">One-Hot</option>
              </select>
            </label>
          </div>

          <div class="fsm-field-grid">
            <label class="fsm-field">
              <span>Inputs</span>
              <input v-model="inputSignalsDraft" type="text" placeholder="X, Y" />
            </label>

            <label class="fsm-field">
              <span>Outputs</span>
              <input v-model="outputSignalsDraft" type="text" placeholder="Z" />
            </label>
          </div>

          <label class="fsm-field">
            <span>Template</span>
            <div class="fsm-inline-select">
              <select v-model="selectedTemplate">
                <option value="">Choose a starter machine</option>
                <option value="sequence_detector">Sequence Detector (101)</option>
                <option value="traffic_light">Traffic Light Controller</option>
                <option value="counter_2bit">2-Bit Counter</option>
              </select>
              <button class="fsm-inline-btn" @click="loadTemplateHandler">Load</button>
            </div>
          </label>
        </section>

        <section class="fsm-card">
          <div class="fsm-card__header">
            <div>
              <p class="fsm-card__eyebrow">Selection</p>
              <h3>Inspector</h3>
            </div>
            <button
              v-if="selectedState || selectedTransition"
              class="fsm-inline-btn"
              @click="deleteSelected"
            >
              Delete
            </button>
          </div>

          <div v-if="selectedState" class="fsm-selection">
            <div class="fsm-selection__badge">State</div>
            <h4>{{ selectedState.label }}</h4>
            <p>
              {{ selectedState.isInitial ? "Initial" : "Regular" }}
              {{ selectedState.isFinal ? "• Final" : "" }}
            </p>
            <button class="fsm-primary-btn" @click="openSelectedStateEditor">Edit State</button>
          </div>

          <div v-else-if="selectedTransition" class="fsm-selection">
            <div class="fsm-selection__badge secondary">Transition</div>
            <h4>{{ transitionSummary(selectedTransition) }}</h4>
            <p>{{ transitionLabel(selectedTransition) }}</p>
            <button class="fsm-primary-btn" @click="openSelectedTransitionEditor">
              Edit Transition
            </button>
          </div>

          <div v-else class="fsm-empty-inspector">
            Select a state or transition on the canvas to inspect and edit it.
          </div>
        </section>

        <section class="fsm-card">
          <div class="fsm-card__header">
            <div>
              <p class="fsm-card__eyebrow">Checks</p>
              <h3>Validation</h3>
            </div>
            <button class="fsm-inline-btn" @click="showMetrics = !showMetrics">
              {{ showMetrics ? "Hide" : "Show" }} Metrics
            </button>
          </div>

          <div class="fsm-validation-list">
            <div
              v-for="message in validationMessages"
              :key="message.text"
              :class="['fsm-validation-item', message.level]"
            >
              <i :class="message.icon"></i>
              <span>{{ message.text }}</span>
            </div>
          </div>

          <div v-if="showMetrics && previewMetrics" class="fsm-metrics-grid">
            <div class="fsm-metric-card">
              <strong>{{ previewMetrics.flipFlops }}</strong>
              <span>Flip-Flops</span>
            </div>
            <div class="fsm-metric-card">
              <strong>{{ previewMetrics.gateEstimate }}</strong>
              <span>Gate Estimate</span>
            </div>
            <div class="fsm-metric-card">
              <strong>{{ previewMetrics.statesBeforeMin }}</strong>
              <span>States</span>
            </div>
          </div>
        </section>

        <section class="fsm-card">
          <div class="fsm-card__header">
            <div>
              <p class="fsm-card__eyebrow">Actions</p>
              <h3>Advanced</h3>
            </div>
          </div>

          <div class="fsm-action-grid">
            <button class="fsm-secondary-btn" @click="minimizeStates">
              <i class="fas fa-compress-arrows-alt"></i>
              Minimize
            </button>
            <button class="fsm-secondary-btn" @click="generateKMaps">
              <i class="fas fa-table"></i>
              K-Maps
            </button>
            <button class="fsm-secondary-btn" @click="exportVerilog">
              <i class="fas fa-file-export"></i>
              Export Verilog
            </button>
            <button class="fsm-secondary-btn" @click="triggerVerilogImport">
              <i class="fas fa-file-import"></i>
              Import Verilog
            </button>
            <button class="fsm-secondary-btn" @click="saveFSM">
              <i class="fas fa-download"></i>
              Save JSON
            </button>
            <button class="fsm-secondary-btn" @click="triggerLoadFSM">
              <i class="fas fa-folder-open"></i>
              Load JSON
            </button>
          </div>

          <input
            ref="fileInput"
            type="file"
            accept=".json"
            style="display: none"
            @change="loadFSM"
          />
          <input
            ref="verilogInput"
            type="file"
            accept=".v,.sv"
            style="display: none"
            @change="importVerilogFSM"
          />
        </section>

        <section v-if="showKMaps && kmapData.length > 0" class="fsm-card">
          <div class="fsm-card__header">
            <div>
              <p class="fsm-card__eyebrow">Logic</p>
              <h3>K-Map Preview</h3>
            </div>
          </div>

          <div class="fsm-kmap-list">
            <article v-for="kmap in kmapData" :key="kmap.variable" class="fsm-kmap-card">
              <header>
                <strong>{{ kmap.variable }}</strong>
                <span>{{ kmap.minimizedExpr || "0" }}</span>
              </header>
              <div class="fsm-kmap-grid" :style="getKmapGridStyle(kmap.variables)">
                <div class="fsm-kmap-cell label"></div>
                <div
                  v-for="column in kmap.colHeaders"
                  :key="`${kmap.variable}-${column}`"
                  class="fsm-kmap-cell label"
                >
                  {{ column }}
                </div>
                <template v-for="(row, rowIndex) in kmap.rows" :key="`${kmap.variable}-row-${rowIndex}`">
                  <div class="fsm-kmap-cell label">{{ kmap.rowHeaders[rowIndex] }}</div>
                  <div
                    v-for="(cell, cellIndex) in row"
                    :key="`${kmap.variable}-${rowIndex}-${cellIndex}`"
                    :class="['fsm-kmap-cell', { grouped: cell.grouped }]"
                  >
                    {{ cell.value }}
                  </div>
                </template>
              </div>
            </article>
          </div>
        </section>
      </aside>
    </div>

    <StatePropertiesDialog
      v-if="showStateDialog && selectedStateData"
      :state="selectedStateData"
      :fsm-type="fsmType"
      :outputs="fsmStore.currentFSM?.outputs || []"
      @save="saveStateProperties"
      @delete="deleteState"
      @close="showStateDialog = false"
    />

    <TransitionPropertiesDialog
      v-if="showTransitionDialog && selectedTransitionData"
      :transition="selectedTransitionData"
      :fsm-type="fsmType"
      :inputs="fsmStore.currentFSM?.inputs || []"
      :outputs="fsmStore.currentFSM?.outputs || []"
      :states="fsmStore.currentFSM?.states || []"
      @save="saveTransitionProperties"
      @delete="deleteTransition"
      @close="showTransitionDialog = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import FSMToolRail from "./FSMToolRail.vue";
import StatePropertiesDialog from "./StatePropertiesDialog.vue";
import TransitionPropertiesDialog from "./TransitionPropertiesDialog.vue";
import { useFSMStore } from "../../../store/fsmStore";
import type {
  FSMState,
  FSMTransition,
  FSMType,
  StateEncoding,
  FSMValidationResult,
} from "../../../types/fsm";
import {
  FSMSynthesizer,
  generateCircuitVerseJSON,
  generateVerilogFromFSM,
  minimizeFSM,
  parseVerilogFSM,
  validateFSM,
} from "../../../simulator/src/fsm";
import { exitFSMMode, storeFSMScopeId } from "../../../simulator/src/fsmMode";
import { loadScope } from "../../../simulator/src/data/load";
import { newCircuit } from "../../../simulator/src/circuit";
import { useSimulatorMobileStore } from "../../../store/simulatorMobileStore";

interface KMapCell {
  value: number | string;
  grouped: boolean;
}

interface KMapData {
  variable: string;
  variables: number;
  colHeaders: string[];
  rowHeaders: string[];
  rows: KMapCell[][];
  minimizedExpr: string;
}

const fsmStore = useFSMStore();
const simulatorMobileStore = useSimulatorMobileStore();

const tool = ref<"select" | "state" | "transition">("select");
const fsmType = ref<FSMType>("MOORE");
const encoding = ref<StateEncoding>("BINARY");

const nameDraft = ref("New FSM");
const inputSignalsDraft = ref("X");
const outputSignalsDraft = ref("Z");
const selectedTemplate = ref("");

const fsmCanvas = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let visibilityObserver: MutationObserver | null = null;
let resizeObserver: ResizeObserver | null = null;

const draggedState = ref<string | null>(null);
const transitionStart = ref<string | null>(null);
const mousePos = ref({ x: 0, y: 0 });
let dragHistoryRecorded = false;

const showStateDialog = ref(false);
const showTransitionDialog = ref(false);
const selectedStateData = ref<FSMState | null>(null);
const selectedTransitionData = ref<FSMTransition | null>(null);

const showMetrics = ref(true);
const showKMaps = ref(false);
const kmapData = ref<KMapData[]>([]);

const fileInput = ref<HTMLInputElement | null>(null);
const verilogInput = ref<HTMLInputElement | null>(null);

const toast = ref<{
  visible: boolean;
  message: string;
  type: "success" | "info" | "error";
}>({
  visible: false,
  message: "",
  type: "info",
});

let toastTimer: ReturnType<typeof setTimeout> | null = null;

const selectedState = computed(() => fsmStore.selectedState);
const selectedTransition = computed(() => fsmStore.selectedTransition);

const validationResult = computed<FSMValidationResult | null>(() => {
  if (!fsmStore.currentFSM) return null;
  return validateFSM(fsmStore.currentFSM);
});

const validationMessages = computed(() => {
  if (!fsmStore.currentFSM) {
    return [
      {
        text: "Create or load an FSM to begin synthesizing.",
        level: "info",
        icon: "fas fa-circle-info",
      },
    ];
  }

  const messages: Array<{ text: string; level: string; icon: string }> = [];
  const validation = validationResult.value;

  if (!validation) return messages;

  if (fsmStore.currentFSM.states.length === 0) {
    messages.push({
      text: "No states yet. Add at least one state on the canvas.",
      level: "info",
      icon: "fas fa-circle-info",
    });
  }

  if (validation.completenessIssues.length === 0 && validation.conflicts.length === 0) {
    messages.push({
      text: "Structure looks good. You can synthesize when ready.",
      level: "success",
      icon: "fas fa-check-circle",
    });
  }

  for (const issue of validation.completenessIssues) {
    messages.push({
      text: issue,
      level: "error",
      icon: "fas fa-exclamation-triangle",
    });
  }

  for (const stateId of validation.unreachableStates) {
    messages.push({
      text: `Unreachable state: ${stateName(stateId)}`,
      level: "warning",
      icon: "fas fa-route",
    });
  }

  for (const stateId of validation.deadStates) {
    messages.push({
      text: `Dead-end state: ${stateName(stateId)}`,
      level: "warning",
      icon: "fas fa-sign-out-alt",
    });
  }

  for (const issue of validation.conflicts) {
    messages.push({
      text: issue,
      level: "error",
      icon: "fas fa-random",
    });
  }

  return messages.slice(0, 6);
});

const previewMetrics = computed(() => {
  if (!fsmStore.currentFSM || fsmStore.currentFSM.states.length === 0) return null;

  try {
    const synthesizer = new FSMSynthesizer(fsmStore.currentFSM);
    const circuitData = synthesizer.synthesize();
    const gateEstimate =
      Object.values(circuitData.nextStateLogic).filter((expr) => expr !== "0" && expr !== "1")
        .length *
        4 +
      Object.values(circuitData.outputLogic).filter((expr) => expr !== "0" && expr !== "1")
        .length *
        2;

    return {
      flipFlops: synthesizer.getFlipFlopCount(),
      gateEstimate,
      statesBeforeMin: fsmStore.currentFSM.states.length,
    };
  } catch {
    return null;
  }
});

const toolRailStats = computed(() => ({
  states: fsmStore.currentFSM?.states.length || 0,
  transitions: fsmStore.currentFSM?.transitions.length || 0,
  flipFlops: previewMetrics.value?.flipFlops || 0,
}));

const validationTone = computed(() => {
  if (!fsmStore.currentFSM || fsmStore.currentFSM.states.length === 0) return "neutral";
  if (!validationResult.value) return "neutral";
  if (!validationResult.value.isValid) return "danger";
  if (validationResult.value.deadStates.length > 0) return "warning";
  return "success";
});

const validationIcon = computed(() => {
  if (validationTone.value === "success") return "fas fa-check-circle";
  if (validationTone.value === "warning") return "fas fa-exclamation-circle";
  if (validationTone.value === "danger") return "fas fa-times-circle";
  return "fas fa-circle-info";
});

const validationLabel = computed(() => {
  if (!fsmStore.currentFSM || fsmStore.currentFSM.states.length === 0) return "Waiting for machine";
  if (validationTone.value === "success") return "Ready to synthesize";
  if (validationTone.value === "warning") return "Synthesis warnings";
  if (validationTone.value === "danger") return "Validation issues";
  return "Draft mode";
});

const stageHint = computed(() => {
  if (tool.value === "state") {
    return "Click anywhere on the canvas to place a new state.";
  }

  if (tool.value === "transition" && transitionStart.value) {
    return `Choose a destination for ${stateName(transitionStart.value)}.`;
  }

  if (tool.value === "transition") {
    return "Click a source state, then a destination state to connect them.";
  }

  return "Drag states to reposition them, or double-click elements to edit details.";
});

const toastIcon = computed(() => {
  if (toast.value.type === "success") return "fas fa-check-circle";
  if (toast.value.type === "error") return "fas fa-exclamation-triangle";
  return "fas fa-circle-info";
});

watch(
  () => fsmStore.currentFSM,
  () => {
    syncDraftsFromFSM();
    drawCanvas();
  },
  { deep: true, immediate: true },
);

watch(tool, () => {
  transitionStart.value = null;
  drawCanvas();
});

watch(fsmType, (value) => {
  if (fsmStore.currentFSM && fsmStore.currentFSM.type !== value) {
    fsmStore.updateMachineConfig({ type: value });
  }
});

watch(encoding, (value) => {
  if (fsmStore.currentFSM && fsmStore.currentFSM.encoding !== value) {
    fsmStore.updateMachineConfig({ encoding: value });
  }
});

onMounted(() => {
  syncVisibility();
  ensureFSMExists();

  const shell = document.getElementById("fsm-editor-tab");
  if (shell) {
    visibilityObserver = new MutationObserver(() => {
      syncVisibility();
      if (shell.style.display !== "none") {
        nextTick(() => initializeCanvas());
      }
    });
    visibilityObserver.observe(shell, { attributes: true, attributeFilter: ["style"] });
  }

  if (fsmCanvas.value?.parentElement) {
    resizeObserver = new ResizeObserver(() => initializeCanvas());
    resizeObserver.observe(fsmCanvas.value.parentElement);
  }

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", initializeCanvas);

  nextTick(() => initializeCanvas());
});

onUnmounted(() => {
  visibilityObserver?.disconnect();
  resizeObserver?.disconnect();
  window.removeEventListener("keydown", handleKeyDown);
  window.removeEventListener("resize", initializeCanvas);
  if (toastTimer) clearTimeout(toastTimer);
});

function syncVisibility() {
  const shell = document.getElementById("fsm-editor-tab");
  const visible = Boolean(shell && shell.style.display !== "none");
  simulatorMobileStore.isFSM = visible;
}

function ensureFSMExists() {
  if (!fsmStore.currentFSM) {
    fsmStore.createNewFSM("New FSM", fsmType.value);
  }
}

function syncDraftsFromFSM() {
  if (!fsmStore.currentFSM) return;

  nameDraft.value = fsmStore.currentFSM.name || "New FSM";
  inputSignalsDraft.value = (fsmStore.currentFSM.inputs || ["X"]).join(", ");
  outputSignalsDraft.value = (fsmStore.currentFSM.outputs || ["Z"]).join(", ");
  fsmType.value = fsmStore.currentFSM.type;
  encoding.value = fsmStore.currentFSM.encoding;
}

function showToast(message: string, type: "success" | "info" | "error" = "info", timeout = 3200) {
  if (toastTimer) clearTimeout(toastTimer);

  toast.value = {
    visible: true,
    message,
    type,
  };

  toastTimer = setTimeout(() => {
    toast.value.visible = false;
  }, timeout);
}

function parseSignals(rawValue: string, fallback: string[]) {
  const nextSignals = rawValue
    .split(",")
    .map((signal) => signal.trim())
    .filter(Boolean);

  return nextSignals.length > 0 ? nextSignals : fallback;
}

function applyMachineSettings() {
  ensureFSMExists();

  fsmStore.updateMachineConfig({
    name: nameDraft.value,
    inputs: parseSignals(inputSignalsDraft.value, ["X"]),
    outputs: parseSignals(outputSignalsDraft.value, ["Z"]),
    type: fsmType.value,
    encoding: encoding.value,
  });

  showToast("Machine settings updated.", "success");
}

function setTool(nextTool: "select" | "state" | "transition") {
  tool.value = nextTool;
}

function stateName(stateId: string) {
  return fsmStore.currentFSM?.states.find((state) => state.id === stateId)?.label || stateId;
}

function transitionLabel(transition: FSMTransition) {
  if (transition.label && transition.label.trim()) return transition.label;

  const inputLabel = Object.entries(transition.inputs || {})
    .map(([name, value]) => `${name}=${value}`)
    .join(", ");
  const outputLabel = Object.entries(transition.outputs || {})
    .map(([name, value]) => `${name}=${value}`)
    .join(", ");

  if (!inputLabel && !outputLabel) return "Transition";
  if (!outputLabel) return inputLabel;
  return `${inputLabel} / ${outputLabel}`;
}

function transitionSummary(transition: FSMTransition) {
  return `${stateName(transition.from)} → ${stateName(transition.to)}`;
}

function initializeCanvas() {
  if (!fsmCanvas.value) return;

  const wrapper = fsmCanvas.value.parentElement;
  if (!wrapper) return;

  const { width, height } = wrapper.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;

  fsmCanvas.value.width = Math.floor(width);
  fsmCanvas.value.height = Math.floor(height);
  ctx = fsmCanvas.value.getContext("2d");
  drawCanvas();
}

interface StateColorScheme {
  fill: string;
  highlight: string;
  border: string;
  text: string;
}

function getStateColor(state: FSMState): StateColorScheme {
  const outputs = state.outputs || {};
  const isGreen = outputs.G === 1 || outputs.g === 1;
  const isYellow = outputs.Y === 1 || outputs.y === 1;
  const isRed = outputs.R === 1 || outputs.r === 1;

  if (isRed && isYellow) {
    return {
      fill: "#fde5cc",
      highlight: "#fff5eb",
      border: "#d97706",
      text: "#9a3412",
    };
  }

  if (isRed) {
    return {
      fill: "#fee2e2",
      highlight: "#fff1f2",
      border: "#ef4444",
      text: "#991b1b",
    };
  }

  if (isYellow) {
    return {
      fill: "#fef3c7",
      highlight: "#fffbea",
      border: "#f59e0b",
      text: "#92400e",
    };
  }

  if (isGreen) {
    return {
      fill: "#d1fae5",
      highlight: "#ecfdf5",
      border: "#10b981",
      text: "#065f46",
    };
  }

  if (state.isInitial) {
    return {
      fill: "#ccfbf1",
      highlight: "#f0fdfa",
      border: "#14b8a6",
      text: "#115e59",
    };
  }

  return {
    fill: "#dbeafe",
    highlight: "#eff6ff",
    border: "#60a5fa",
    text: "#1d4ed8",
  };
}

function drawCanvas() {
  if (!ctx || !fsmCanvas.value) return;

  ctx.clearRect(0, 0, fsmCanvas.value.width, fsmCanvas.value.height);
  drawGrid();

  if (!fsmStore.currentFSM) return;

  for (const transition of fsmStore.currentFSM.transitions) {
    drawTransition(transition);
  }

  for (const state of fsmStore.currentFSM.states) {
    drawState(state);
  }

  if (tool.value === "transition" && transitionStart.value) {
    const state = fsmStore.currentFSM.states.find((item) => item.id === transitionStart.value);
    if (!state) return;

    ctx.save();
    ctx.strokeStyle = "rgba(15, 118, 110, 0.7)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(state.position.x, state.position.y);
    ctx.lineTo(mousePos.value.x, mousePos.value.y);
    ctx.stroke();
    ctx.restore();
  }
}

function drawGrid() {
  if (!ctx || !fsmCanvas.value) return;

  ctx.save();
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, fsmCanvas.value.width, fsmCanvas.value.height);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
  ctx.lineWidth = 1;

  for (let x = 0; x <= fsmCanvas.value.width; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, fsmCanvas.value.height);
    ctx.stroke();
  }

  for (let y = 0; y <= fsmCanvas.value.height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(fsmCanvas.value.width, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawState(state: FSMState) {
  if (!ctx) return;

  const color = getStateColor(state);
  const radius = 36;
  const { x, y } = state.position;

  ctx.save();

  const gradient = ctx.createRadialGradient(x - 10, y - 12, 4, x, y, radius);
  gradient.addColorStop(0, color.highlight);
  gradient.addColorStop(1, color.fill);

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = fsmStore.selectedStateId === state.id ? "#f97316" : color.border;
  ctx.lineWidth = fsmStore.selectedStateId === state.id ? 3.5 : 2.2;
  ctx.stroke();

  if (state.isFinal) {
    ctx.beginPath();
    ctx.arc(x, y, radius - 7, 0, Math.PI * 2);
    ctx.strokeStyle = color.border;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  ctx.fillStyle = color.text;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(state.label || state.id, x, y);

  if (state.isInitial) {
    ctx.strokeStyle = "#0f766e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - radius - 34, y);
    ctx.lineTo(x - radius - 8, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x - radius - 8, y);
    ctx.lineTo(x - radius - 18, y - 7);
    ctx.lineTo(x - radius - 18, y + 7);
    ctx.closePath();
    ctx.fillStyle = "#0f766e";
    ctx.fill();
  }

  ctx.restore();
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(px - x1, py - y1);

  const projection = ((px - x1) * dx + (py - y1) * dy) / lengthSquared;
  const t = Math.max(0, Math.min(1, projection));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function getTransitionGeometry(transition: FSMTransition) {
  const fromState = fsmStore.currentFSM?.states.find((state) => state.id === transition.from);
  const toState = fsmStore.currentFSM?.states.find((state) => state.id === transition.to);
  if (!fromState || !toState) return null;

  const radius = 36;

  if (transition.from === transition.to) {
    const centerX = fromState.position.x + 2;
    const centerY = fromState.position.y - 64;
    return {
      type: "loop" as const,
      centerX,
      centerY,
      radius: 24,
      labelX: centerX,
      labelY: centerY - 36,
    };
  }

  const dx = toState.position.x - fromState.position.x;
  const dy = toState.position.y - fromState.position.y;
  const angle = Math.atan2(dy, dx);
  const startX = fromState.position.x + radius * Math.cos(angle);
  const startY = fromState.position.y + radius * Math.sin(angle);
  const endX = toState.position.x - radius * Math.cos(angle);
  const endY = toState.position.y - radius * Math.sin(angle);

  const pairedTransition = fsmStore.currentFSM?.transitions.find(
    (item) => item.id !== transition.id && item.from === transition.to && item.to === transition.from,
  );

  const midX = (startX + endX) / 2;
  const midY = (startY + endY) / 2;
  const normalX = -dy / (Math.hypot(dx, dy) || 1);
  const normalY = dx / (Math.hypot(dx, dy) || 1);
  const direction = transition.from.localeCompare(transition.to) > 0 ? 1 : -1;
  const curveAmount = pairedTransition ? 30 * direction : 10;

  const controlX = midX + normalX * curveAmount;
  const controlY = midY + normalY * curveAmount;

  const labelX = 0.25 * startX + 0.5 * controlX + 0.25 * endX;
  const labelY = 0.25 * startY + 0.5 * controlY + 0.25 * endY;

  return {
    type: "curve" as const,
    startX,
    startY,
    endX,
    endY,
    controlX,
    controlY,
    labelX,
    labelY,
  };
}

function drawTransition(transition: FSMTransition) {
  if (!ctx) return;
  const geometry = getTransitionGeometry(transition);
  if (!geometry) return;

  const isSelected = fsmStore.selectedTransitionId === transition.id;
  const strokeColor = isSelected ? "#f97316" : "#334155";

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = isSelected ? 3.2 : 2;

  if (geometry.type === "loop") {
    ctx.beginPath();
    ctx.arc(geometry.centerX, geometry.centerY, geometry.radius, 0.35 * Math.PI, 2.3 * Math.PI);
    ctx.stroke();

    const arrowAngle = 0.48 * Math.PI;
    const arrowX = geometry.centerX + geometry.radius * Math.cos(arrowAngle);
    const arrowY = geometry.centerY + geometry.radius * Math.sin(arrowAngle);
    drawArrowHead(arrowX, arrowY, arrowAngle + Math.PI / 2);
  } else {
    ctx.beginPath();
    ctx.moveTo(geometry.startX, geometry.startY);
    ctx.quadraticCurveTo(
      geometry.controlX,
      geometry.controlY,
      geometry.endX,
      geometry.endY,
    );
    ctx.stroke();

    const tangentAngle = Math.atan2(
      geometry.endY - geometry.controlY,
      geometry.endX - geometry.controlX,
    );
    drawArrowHead(geometry.endX, geometry.endY, tangentAngle);
  }

  const label = transitionLabel(transition);
  ctx.fillStyle = "#0f172a";
  ctx.font = "600 12px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, geometry.labelX, geometry.labelY - 2);
  ctx.restore();
}

function drawArrowHead(x: number, y: number, angle: number) {
  if (!ctx) return;

  const size = 10;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(
    x - size * Math.cos(angle - Math.PI / 6),
    y - size * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x - size * Math.cos(angle + Math.PI / 6),
    y - size * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
}

function getCanvasCoordinates(event: MouseEvent) {
  if (!fsmCanvas.value) return { x: 0, y: 0 };
  const rect = fsmCanvas.value.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function findStateAt(x: number, y: number) {
  if (!fsmStore.currentFSM) return null;

  return (
    fsmStore.currentFSM.states.find(
      (state) => Math.hypot(x - state.position.x, y - state.position.y) <= 38,
    ) || null
  );
}

function isPointNearCurve(
  x: number,
  y: number,
  geometry: ReturnType<typeof getTransitionGeometry>,
  tolerance = 12,
) {
  if (!geometry) return false;

  if (geometry.type === "loop") {
    const distance = Math.hypot(x - geometry.centerX, y - geometry.centerY);
    return Math.abs(distance - geometry.radius) <= tolerance;
  }

  let lastX = geometry.startX;
  let lastY = geometry.startY;

  for (let step = 1; step <= 24; step += 1) {
    const t = step / 24;
    const curveX =
      (1 - t) * (1 - t) * geometry.startX +
      2 * (1 - t) * t * geometry.controlX +
      t * t * geometry.endX;
    const curveY =
      (1 - t) * (1 - t) * geometry.startY +
      2 * (1 - t) * t * geometry.controlY +
      t * t * geometry.endY;

    if (pointToSegmentDistance(x, y, lastX, lastY, curveX, curveY) <= tolerance) {
      return true;
    }

    lastX = curveX;
    lastY = curveY;
  }

  return false;
}

function findTransitionAt(x: number, y: number) {
  if (!fsmStore.currentFSM) return null;

  return (
    fsmStore.currentFSM.transitions.find((transition) =>
      isPointNearCurve(x, y, getTransitionGeometry(transition)),
    ) || null
  );
}

function buildDefaultInputs() {
  const signals = fsmStore.currentFSM?.inputs || ["X"];
  return Object.fromEntries(signals.map((signal) => [signal, 0]));
}

function buildDefaultOutputs() {
  const signals = fsmStore.currentFSM?.outputs || ["Z"];
  return Object.fromEntries(signals.map((signal) => [signal, 0]));
}

function handleMouseDown(event: MouseEvent) {
  ensureFSMExists();
  if (!fsmStore.currentFSM) return;

  const { x, y } = getCanvasCoordinates(event);
  mousePos.value = { x, y };

  const clickedState = findStateAt(x, y);
  const clickedTransition = clickedState ? null : findTransitionAt(x, y);

  if (tool.value === "select") {
    if (clickedState) {
      fsmStore.selectState(clickedState.id);
      draggedState.value = clickedState.id;
      dragHistoryRecorded = false;
    } else if (clickedTransition) {
      fsmStore.selectTransition(clickedTransition.id);
      transitionStart.value = null;
    } else {
      fsmStore.selectState(null);
      fsmStore.selectTransition(null);
      transitionStart.value = null;
    }

    drawCanvas();
    return;
  }

  if (tool.value === "state") {
    const id = fsmStore.addState({
      label: `S${fsmStore.currentFSM.states.length}`,
      position: { x, y },
      outputs: buildDefaultOutputs(),
    });
    fsmStore.selectState(id);
    drawCanvas();
    return;
  }

  if (tool.value === "transition") {
    if (!clickedState) {
      transitionStart.value = null;
      drawCanvas();
      return;
    }

    if (!transitionStart.value) {
      transitionStart.value = clickedState.id;
      fsmStore.selectState(clickedState.id);
      drawCanvas();
      return;
    }

    const transitionId = fsmStore.addTransition({
      from: transitionStart.value,
      to: clickedState.id,
      inputs: buildDefaultInputs(),
      outputs: buildDefaultOutputs(),
      label: "",
    });

    fsmStore.selectTransition(transitionId);
    transitionStart.value = null;
    showToast("Transition added. Double-click it to fine-tune labels or signals.", "info");
    drawCanvas();
  }
}

function handleMouseMove(event: MouseEvent) {
  const { x, y } = getCanvasCoordinates(event);
  mousePos.value = { x, y };

  if (draggedState.value) {
    if (!dragHistoryRecorded) {
      fsmStore.snapshotHistory();
      dragHistoryRecorded = true;
    }

    fsmStore.moveState(draggedState.value, { x, y });
    drawCanvas();
    return;
  }

  if (transitionStart.value) {
    drawCanvas();
  }
}

function handleMouseUp() {
  draggedState.value = null;
  dragHistoryRecorded = false;
}

function handleDoubleClick(event: MouseEvent) {
  const { x, y } = getCanvasCoordinates(event);
  const clickedState = findStateAt(x, y);

  if (clickedState) {
    selectedStateData.value = { ...clickedState };
    showStateDialog.value = true;
    return;
  }

  const clickedTransition = findTransitionAt(x, y);
  if (clickedTransition) {
    selectedTransitionData.value = { ...clickedTransition };
    showTransitionDialog.value = true;
  }
}

function openSelectedStateEditor() {
  if (!selectedState.value) return;
  selectedStateData.value = { ...selectedState.value };
  showStateDialog.value = true;
}

function openSelectedTransitionEditor() {
  if (!selectedTransition.value) return;
  selectedTransitionData.value = { ...selectedTransition.value };
  showTransitionDialog.value = true;
}

function saveStateProperties(updates: Partial<FSMState>) {
  if (!selectedStateData.value) return;
  fsmStore.updateState(selectedStateData.value.id, updates);
  showStateDialog.value = false;
  drawCanvas();
}

function deleteState() {
  if (!selectedStateData.value) return;
  fsmStore.removeState(selectedStateData.value.id);
  showStateDialog.value = false;
  selectedStateData.value = null;
  drawCanvas();
}

function saveTransitionProperties(updates: Partial<FSMTransition>) {
  if (!selectedTransitionData.value) return;
  fsmStore.updateTransition(selectedTransitionData.value.id, updates);
  showTransitionDialog.value = false;
  drawCanvas();
}

function deleteTransition() {
  if (!selectedTransitionData.value) return;
  fsmStore.removeTransition(selectedTransitionData.value.id);
  showTransitionDialog.value = false;
  selectedTransitionData.value = null;
  drawCanvas();
}

function deleteSelected() {
  if (fsmStore.selectedStateId) {
    fsmStore.removeState(fsmStore.selectedStateId);
    showToast("State deleted.", "info");
    drawCanvas();
    return;
  }

  if (fsmStore.selectedTransitionId) {
    fsmStore.removeTransition(fsmStore.selectedTransitionId);
    showToast("Transition deleted.", "info");
    drawCanvas();
    return;
  }

  showToast("Select a state or transition first.", "info");
}

function performUndo() {
  if (fsmStore.undo()) {
    drawCanvas();
  }
}

function performRedo() {
  if (fsmStore.redo()) {
    drawCanvas();
  }
}

function clearCanvas() {
  if (!window.confirm("Clear the current FSM?")) return;

  fsmStore.createNewFSM(nameDraft.value || "New FSM", fsmType.value);
  transitionStart.value = null;
  showToast("Canvas reset.", "info");
  drawCanvas();
}

function loadTemplateHandler() {
  if (!selectedTemplate.value) {
    showToast("Choose a template first.", "info");
    return;
  }

  fsmStore.loadTemplate(selectedTemplate.value);
  selectedTemplate.value = "";
  showKMaps.value = false;
  kmapData.value = [];
  showToast("Template loaded.", "success");
  drawCanvas();
}

function synthesizeCircuit() {
  if (!fsmStore.currentFSM) {
    showToast("Create an FSM before synthesizing.", "error");
    return;
  }

  const fsm = fsmStore.currentFSM;
  const validation = validateFSM(fsm);

  if (fsm.states.length === 0) {
    showToast("Add at least one state before synthesis.", "error");
    return;
  }

  if (!fsm.initialState) {
    showToast("Mark one state as the initial state.", "error");
    return;
  }

  if (fsm.transitions.length === 0) {
    showToast("Create at least one transition before synthesis.", "error");
    return;
  }

  if (!validation.isValid) {
    showToast(validationMessages.value[0]?.text || "Validation failed.", "error");
    return;
  }

  try {
    const projectData = generateCircuitVerseJSON(fsm) as any;
    if (!projectData?.scopes?.length) {
      throw new Error("Circuit generation returned no scopes.");
    }

    const scopeName = projectData.scopes[0].name;
    const scope = newCircuit(scopeName, undefined, false, false);
    if (!scope) {
      throw new Error("Unable to create a synthesized circuit tab.");
    }

    loadScope(scope, projectData.scopes[0]);

    const synthesizer = new FSMSynthesizer(fsm);
    synthesizer.synthesize();

    storeFSMScopeId();
    showToast(
      `Created ${scopeName} with ${synthesizer.getFlipFlopCount()} flip-flops.`,
      "success",
      4200,
    );

    exitFSMMode();
    simulatorMobileStore.isFSM = false;
  } catch (error) {
    console.error("FSM synthesis failed:", error);
    showToast(
      `Synthesis failed: ${error instanceof Error ? error.message : String(error)}`,
      "error",
    );
  }
}

function minimizeStates() {
  if (!fsmStore.currentFSM) {
    showToast("No FSM available to minimize.", "error");
    return;
  }

  if (fsmStore.currentFSM.states.length < 2) {
    showToast("Add at least two states before minimizing.", "info");
    return;
  }

  try {
    const result = minimizeFSM(fsmStore.currentFSM);

    if (result.statesReduced === 0) {
      showToast("No equivalent states were found.", "info");
      return;
    }

    fsmStore.loadFSMFromJSON(JSON.stringify(result.minimizedFSM));
    showToast(
      `State minimization reduced ${result.originalStates} states to ${result.minimizedStates}.`,
      "success",
    );
    drawCanvas();
  } catch (error) {
    showToast(
      `Minimization failed: ${error instanceof Error ? error.message : String(error)}`,
      "error",
    );
  }
}

function saveFSM() {
  const data = fsmStore.saveFSMToJSON();
  if (!data) {
    showToast("There is no FSM to save.", "error");
    return;
  }

  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${(fsmStore.currentFSM?.name || "fsm").replace(/\s+/g, "_")}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function triggerLoadFSM() {
  fileInput.value?.click();
}

function loadFSM(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (loadEvent) => {
    try {
      const text = loadEvent.target?.result as string;
      if (!fsmStore.loadFSMFromJSON(text)) {
        throw new Error("File contents are not a valid FSM.");
      }

      showToast("FSM loaded successfully.", "success");
      drawCanvas();
    } catch (error) {
      showToast(
        `Unable to load FSM: ${error instanceof Error ? error.message : String(error)}`,
        "error",
      );
    }
  };

  reader.readAsText(file);
  (event.target as HTMLInputElement).value = "";
}

function triggerVerilogImport() {
  verilogInput.value?.click();
}

function importVerilogFSM(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (loadEvent) => {
    try {
      const code = loadEvent.target?.result as string;
      const result = parseVerilogFSM(code);
      if (!result.success || !result.fsm) {
        throw new Error(result.error || "This Verilog file did not parse as an FSM.");
      }

      fsmStore.loadFSMFromJSON(JSON.stringify(result.fsm));
      showToast("Verilog FSM imported.", "success");
      drawCanvas();
    } catch (error) {
      showToast(
        `Import failed: ${error instanceof Error ? error.message : String(error)}`,
        "error",
      );
    }
  };

  reader.readAsText(file);
  (event.target as HTMLInputElement).value = "";
}

function exportVerilog() {
  if (!fsmStore.currentFSM) {
    showToast("There is no FSM to export.", "error");
    return;
  }

  try {
    const verilog = generateVerilogFromFSM(fsmStore.currentFSM);
    const blob = new Blob([verilog], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${fsmStore.currentFSM.name.replace(/\s+/g, "_").toLowerCase()}.v`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  } catch (error) {
    showToast(
      `Unable to export Verilog: ${error instanceof Error ? error.message : String(error)}`,
      "error",
    );
  }
}

function handleKeyDown(event: KeyboardEvent) {
  const shell = document.getElementById("fsm-editor-tab");
  if (!shell || shell.style.display === "none") return;

  if (event.ctrlKey && event.key.toLowerCase() === "z") {
    event.preventDefault();
    performUndo();
    return;
  }

  if (event.ctrlKey && event.key.toLowerCase() === "y") {
    event.preventDefault();
    performRedo();
    return;
  }

  if (event.key.toLowerCase() === "s" && !event.ctrlKey) {
    setTool("select");
    return;
  }

  if (event.key.toLowerCase() === "a" && !event.ctrlKey) {
    setTool("state");
    return;
  }

  if (event.key.toLowerCase() === "t" && !event.ctrlKey) {
    setTool("transition");
    return;
  }

  if (
    (event.key === "Delete" || event.key === "Backspace") &&
    document.activeElement?.tagName !== "INPUT" &&
    document.activeElement?.tagName !== "TEXTAREA"
  ) {
    deleteSelected();
  }
}

function exitFSMEditor() {
  transitionStart.value = null;
  toast.value.visible = false;
  exitFSMMode();
  simulatorMobileStore.isFSM = false;
}

function computeNextFFValue(
  fsm: NonNullable<typeof fsmStore.currentFSM>,
  stateCode: string,
  inputCode: string,
  ffIndex: number,
  numFFs: number,
) {
  const stateIndex = Number.parseInt(stateCode.padStart(numFFs, "0"), 2);
  const state = fsm.states[stateIndex];
  if (!state) return 0;

  const transition = fsm.transitions.find((item) => {
    if (item.from !== state.id) return false;
    const expected = Object.values(item.inputs)[0];
    return Number(expected) === Number(inputCode[0] || 0);
  });

  if (!transition) return 0;

  const nextIndex = fsm.states.findIndex((item) => item.id === transition.to);
  if (nextIndex < 0) return 0;

  const nextBinary = nextIndex.toString(2).padStart(numFFs, "0");
  return Number(nextBinary[numFFs - ffIndex - 1] || "0");
}

function minimizeFromKmap(
  rows: KMapCell[][],
  rowHeaders: string[],
  colHeaders: string[],
  numFFs: number,
) {
  const terms: string[] = [];

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < rows[rowIndex].length; columnIndex += 1) {
      if (rows[rowIndex][columnIndex].value !== 1) continue;

      const rowBits = rowHeaders[rowIndex];
      const columnBits = colHeaders[columnIndex];
      const bits: string[] = [];

      if (numFFs >= 1) {
        bits.push(rowBits[0] === "1" ? "Q1" : "Q1'");
      }
      if (numFFs >= 2 && rowBits.length > 1) {
        bits.push(rowBits[1] === "1" ? "Q0" : "Q0'");
      }
      bits.push(columnBits[0] === "1" ? "X" : "X'");
      terms.push(bits.join("·"));
    }
  }

  return terms.length ? terms.join(" + ") : "0";
}

function generateSingleKMap(
  fsm: NonNullable<typeof fsmStore.currentFSM>,
  ffIndex: number,
  numFFs: number,
  variable: string,
): KMapData {
  const numVars = numFFs + (fsm.inputs?.length || 1);
  const rows = numVars >= 3 ? 4 : 2;
  const cols = numVars >= 3 ? 4 : 2;
  const grayCode2 = ["0", "1"];
  const grayCode4 = ["00", "01", "11", "10"];

  const rowHeaders = numFFs >= 2 ? grayCode4.slice(0, rows) : grayCode2;
  const colHeaders = cols === 4 ? grayCode4 : grayCode2;

  const dataRows: KMapCell[][] = [];

  for (const rowHeader of rowHeaders) {
    const row: KMapCell[] = [];
    for (const colHeader of colHeaders) {
      const value = computeNextFFValue(fsm, rowHeader, colHeader, ffIndex, numFFs);
      row.push({ value, grouped: value === 1 });
    }
    dataRows.push(row);
  }

  return {
    variable,
    variables: numVars,
    rowHeaders: rowHeaders.map((header) => `Q=${header}`),
    colHeaders: colHeaders.map((header) => `X=${header}`),
    rows: dataRows,
    minimizedExpr: minimizeFromKmap(dataRows, rowHeaders, colHeaders, numFFs),
  };
}

function generateOutputKMap(
  fsm: NonNullable<typeof fsmStore.currentFSM>,
  outputName: string,
  numFFs: number,
): KMapData {
  const grayCode2 = ["0", "1"];
  const grayCode4 = ["00", "01", "11", "10"];
  const rowHeaders = numFFs >= 2 ? grayCode4 : grayCode2;
  const colHeaders = grayCode2;

  const rows = rowHeaders.map((stateBits) => {
    const stateIndex = Number.parseInt(stateBits, 2);
    const state = fsm.states[stateIndex];

    return colHeaders.map(() => {
      const value = state?.outputs?.[outputName] || 0;
      return { value, grouped: value === 1 };
    });
  });

  return {
    variable: outputName,
    variables: numFFs,
    rowHeaders: rowHeaders.map((header) => `Q=${header}`),
    colHeaders: colHeaders.map((header) => `X=${header}`),
    rows,
    minimizedExpr: "",
  };
}

function generateKMaps() {
  if (!fsmStore.currentFSM || fsmStore.currentFSM.states.length === 0) {
    showToast("Add states before generating K-Maps.", "error");
    return;
  }

  const fsm = fsmStore.currentFSM;
  const numFFs = Math.ceil(Math.log2(fsm.states.length || 1)) || 1;
  const nextMaps: KMapData[] = [];

  for (let ffIndex = 0; ffIndex < numFFs; ffIndex += 1) {
    nextMaps.push(generateSingleKMap(fsm, ffIndex, numFFs, `Q${ffIndex}+`));
  }

  if (fsm.type === "MOORE") {
    for (const output of fsm.outputs) {
      nextMaps.push(generateOutputKMap(fsm, output, numFFs));
    }
  }

  kmapData.value = nextMaps;
  showKMaps.value = true;
  showToast(`Generated ${nextMaps.length} K-Map views.`, "success");
}

function getKmapGridStyle(variables: number) {
  const columns = variables >= 3 ? 5 : 3;
  return {
    display: "grid",
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
  };
}
</script>

<style scoped>
.fsm-editor-shell {
  position: fixed;
  inset: 40px 0 0;
  z-index: 100;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(circle at top left, rgba(15, 118, 110, 0.09), transparent 32%),
    radial-gradient(circle at top right, rgba(249, 115, 22, 0.1), transparent 28%),
    linear-gradient(180deg, #f7f5f0 0%, #f8fafc 100%);
}

.fsm-editor-header {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: flex-start;
  padding: 18px 24px 16px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(18px);
}

.fsm-editor-header__title h2 {
  margin: 2px 0 4px;
  font-size: 1.45rem;
  color: #0f172a;
}

.fsm-editor-header__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #0f766e;
}

.fsm-editor-header__subtitle {
  color: #64748b;
  font-size: 0.92rem;
}

.fsm-editor-header__status {
  display: flex;
  align-items: center;
  gap: 10px;
}

.fsm-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  padding: 10px 14px;
  font-size: 0.84rem;
  font-weight: 700;
}

.fsm-pill.success {
  background: rgba(209, 250, 229, 0.9);
  color: #047857;
}

.fsm-pill.warning {
  background: rgba(254, 243, 199, 0.95);
  color: #b45309;
}

.fsm-pill.danger {
  background: rgba(254, 226, 226, 0.95);
  color: #b91c1c;
}

.fsm-pill.neutral {
  background: rgba(226, 232, 240, 0.95);
  color: #475569;
}

.fsm-close-btn,
.fsm-ghost-btn,
.fsm-inline-btn,
.fsm-primary-btn,
.fsm-secondary-btn {
  border: none;
  cursor: pointer;
  font-weight: 700;
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.fsm-ghost-btn,
.fsm-inline-btn,
.fsm-secondary-btn {
  border-radius: 16px;
  padding: 10px 14px;
  background: rgba(248, 250, 252, 0.92);
  color: #334155;
}

.fsm-close-btn {
  width: 44px;
  height: 44px;
  border-radius: 999px;
  background: rgba(255, 241, 242, 0.92);
  color: #be185d;
}

.fsm-editor-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 112px 1fr 360px;
}

.fsm-stage {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fsm-stage__topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 18px 12px;
}

.fsm-stage__hint {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: #475569;
  font-size: 0.88rem;
}

.fsm-stage__counts {
  display: inline-flex;
  gap: 12px;
  color: #64748b;
  font-size: 0.84rem;
  font-weight: 700;
}

.fsm-stage__canvas-shell {
  position: relative;
  flex: 1;
  margin: 0 18px 18px;
  border-radius: 28px;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(148, 163, 184, 0.18);
  background: rgba(255, 255, 255, 0.78);
}

.fsm-stage__canvas {
  width: 100%;
  height: 100%;
  display: block;
  cursor: crosshair;
}

.fsm-empty-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  text-align: center;
  padding: 24px;
  pointer-events: none;
}

.fsm-empty-state__icon {
  width: 72px;
  height: 72px;
  border-radius: 24px;
  display: grid;
  place-items: center;
  font-size: 1.5rem;
  background: linear-gradient(135deg, rgba(15, 118, 110, 0.16), rgba(249, 115, 22, 0.12));
  color: #0f766e;
  margin: 0 auto 16px;
}

.fsm-empty-state h3 {
  margin: 0 0 8px;
  color: #0f172a;
}

.fsm-empty-state p {
  margin: 0;
  max-width: 380px;
  color: #64748b;
}

.fsm-toast {
  position: absolute;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 280px;
  max-width: calc(100% - 32px);
  border-radius: 999px;
  padding: 12px 16px;
  color: white;
  font-weight: 700;
  box-shadow: 0 18px 32px rgba(15, 23, 42, 0.24);
}

.fsm-toast.success {
  background: linear-gradient(135deg, #059669, #0f766e);
}

.fsm-toast.info {
  background: linear-gradient(135deg, #0f172a, #334155);
}

.fsm-toast.error {
  background: linear-gradient(135deg, #be123c, #b91c1c);
}

.fsm-toast-enter-active,
.fsm-toast-leave-active {
  transition: all 0.2s ease;
}

.fsm-toast-enter-from,
.fsm-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

.fsm-inspector {
  padding: 18px;
  overflow-y: auto;
  border-left: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(255, 255, 255, 0.64);
  backdrop-filter: blur(18px);
  display: grid;
  gap: 16px;
}

.fsm-card {
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.16);
  box-shadow: 0 18px 30px rgba(15, 23, 42, 0.08);
  padding: 18px;
  display: grid;
  gap: 16px;
}

.fsm-card__header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.fsm-card__header h3 {
  margin: 2px 0 0;
  color: #0f172a;
  font-size: 1.05rem;
}

.fsm-card__eyebrow {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #0f766e;
}

.fsm-field,
.fsm-field-grid {
  display: grid;
  gap: 12px;
}

.fsm-field span {
  font-size: 0.82rem;
  font-weight: 700;
  color: #334155;
}

.fsm-field input,
.fsm-field select {
  width: 100%;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 16px;
  padding: 12px 14px;
  background: rgba(248, 250, 252, 0.92);
}

.fsm-field-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.fsm-inline-select {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
}

.fsm-selection {
  display: grid;
  gap: 10px;
}

.fsm-selection h4 {
  margin: 0;
  font-size: 1rem;
  color: #0f172a;
}

.fsm-selection p,
.fsm-empty-inspector {
  margin: 0;
  color: #64748b;
  font-size: 0.9rem;
}

.fsm-selection__badge {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  padding: 7px 11px;
  border-radius: 999px;
  background: rgba(15, 118, 110, 0.12);
  color: #0f766e;
  font-size: 0.78rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.fsm-selection__badge.secondary {
  background: rgba(59, 130, 246, 0.12);
  color: #1d4ed8;
}

.fsm-primary-btn {
  border-radius: 18px;
  padding: 12px 16px;
  background: linear-gradient(135deg, #0f766e, #115e59);
  color: #f8fafc;
}

.fsm-action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.fsm-secondary-btn {
  border-radius: 18px;
  padding: 12px 14px;
  text-align: left;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: #334155;
}

.fsm-validation-list,
.fsm-kmap-list {
  display: grid;
  gap: 10px;
}

.fsm-validation-item {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  border-radius: 18px;
  padding: 12px 14px;
  font-size: 0.88rem;
}

.fsm-validation-item.success {
  background: rgba(236, 253, 245, 0.9);
  color: #047857;
}

.fsm-validation-item.warning {
  background: rgba(255, 247, 237, 0.9);
  color: #c2410c;
}

.fsm-validation-item.error {
  background: rgba(255, 241, 242, 0.94);
  color: #b91c1c;
}

.fsm-validation-item.info {
  background: rgba(241, 245, 249, 0.92);
  color: #475569;
}

.fsm-metrics-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.fsm-metric-card {
  border-radius: 18px;
  padding: 14px 12px;
  text-align: center;
  background: rgba(248, 250, 252, 0.92);
}

.fsm-metric-card strong {
  display: block;
  color: #0f172a;
  font-size: 1.05rem;
}

.fsm-metric-card span {
  color: #64748b;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.fsm-kmap-card {
  border-radius: 20px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  padding: 14px;
  background: rgba(248, 250, 252, 0.9);
}

.fsm-kmap-card header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
  color: #0f172a;
}

.fsm-kmap-grid {
  gap: 1px;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(148, 163, 184, 0.18);
}

.fsm-kmap-cell {
  padding: 8px;
  text-align: center;
  background: white;
  font-size: 0.82rem;
}

.fsm-kmap-cell.label {
  background: rgba(226, 232, 240, 0.9);
  font-weight: 700;
  color: #334155;
}

.fsm-kmap-cell.grouped {
  background: rgba(209, 250, 229, 0.94);
  color: #047857;
  font-weight: 700;
}

@media (max-width: 1400px) {
  .fsm-editor-body {
    grid-template-columns: 112px 1fr 320px;
  }

  .fsm-metrics-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
