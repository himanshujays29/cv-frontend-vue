import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type {
  FSMDefinition,
  FSMState,
  FSMTransition,
  FSMType,
  StateEncoding,
} from "../types/fsm";

const DEFAULT_INPUTS = ["X"];
const DEFAULT_OUTPUTS = ["Z"];
const MAX_HISTORY_SIZE = 50;

function cloneFSM<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function getNextId(prefix: string, existingIds: string[]): string {
  const used = new Set(
    existingIds
      .map((id) => {
        if (!id.startsWith(prefix)) return Number.NaN;
        return Number.parseInt(id.slice(prefix.length), 10);
      })
      .filter((value) => Number.isFinite(value)),
  );

  let candidate = 0;
  while (used.has(candidate)) {
    candidate += 1;
  }

  return `${prefix}${candidate}`;
}

function normalizeSignalList(signals: string[], fallback: string[]): string[] {
  const nextSignals: string[] = [];
  const seen = new Set<string>();

  for (const signal of signals) {
    const trimmed = signal.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    nextSignals.push(trimmed);
  }

  return nextSignals.length > 0 ? nextSignals : [...fallback];
}

function syncNumericRecord(
  existing: Record<string, number> | undefined,
  keys: string[],
): Record<string, number> {
  const synced: Record<string, number> = {};

  for (const key of keys) {
    synced[key] = Number(existing?.[key] ?? 0);
  }

  return synced;
}

function syncMixedRecord(
  existing: Record<string, number | string> | undefined,
  keys: string[],
): Record<string, number | string> {
  const synced: Record<string, number | string> = {};

  for (const key of keys) {
    synced[key] = existing?.[key] ?? 0;
  }

  return synced;
}

function buildBlankFSM(name: string, type: FSMType = "MOORE"): FSMDefinition {
  return {
    name,
    type,
    states: [],
    transitions: [],
    inputs: [...DEFAULT_INPUTS],
    outputs: [...DEFAULT_OUTPUTS],
    initialState: "",
    encoding: "BINARY",
  };
}

export const useFSMStore = defineStore("fsmStore", () => {
  const currentFSM = ref<FSMDefinition | null>(null);
  const isPanelVisible = ref(false);
  const selectedStateId = ref<string | null>(null);
  const selectedTransitionId = ref<string | null>(null);
  const isEditMode = ref(true);

  const undoStack = ref<string[]>([]);
  const redoStack = ref<string[]>([]);

  const canUndo = computed(() => undoStack.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);

  const selectedState = computed(() => {
    if (!currentFSM.value || !selectedStateId.value) return null;
    return currentFSM.value.states.find((state) => state.id === selectedStateId.value) ?? null;
  });

  const selectedTransition = computed(() => {
    if (!currentFSM.value || !selectedTransitionId.value) return null;
    return (
      currentFSM.value.transitions.find(
        (transition) => transition.id === selectedTransitionId.value,
      ) ?? null
    );
  });

  function clearSelections() {
    selectedStateId.value = null;
    selectedTransitionId.value = null;
  }

  function snapshotHistory() {
    if (!currentFSM.value) return;

    undoStack.value.push(JSON.stringify(currentFSM.value));
    if (undoStack.value.length > MAX_HISTORY_SIZE) {
      undoStack.value.shift();
    }
    redoStack.value = [];
  }

  function replaceFSM(nextFSM: FSMDefinition, clearHistory = true) {
    currentFSM.value = cloneFSM(nextFSM);
    clearSelections();

    if (clearHistory) {
      undoStack.value = [];
      redoStack.value = [];
    }
  }

  function createNewFSM(name: string, type: FSMType = "MOORE") {
    replaceFSM(buildBlankFSM(name, type));
  }

  function ensureFSM() {
    if (!currentFSM.value) {
      createNewFSM("New FSM");
    }
  }

  function addState(state: Partial<FSMState>): string {
    ensureFSM();
    snapshotHistory();

    const fsm = currentFSM.value!;
    const id = getNextId(
      "S",
      fsm.states.map((item) => item.id),
    );
    const isInitial = state.isInitial ?? fsm.states.length === 0;

    if (isInitial) {
      fsm.states.forEach((item) => {
        item.isInitial = false;
      });
      fsm.initialState = id;
    }

    const newState: FSMState = {
      id,
      label: state.label || id,
      isInitial,
      isFinal: state.isFinal ?? false,
      position: state.position || { x: 240, y: 220 },
      outputs: syncNumericRecord(state.outputs, fsm.outputs),
    };

    fsm.states.push(newState);
    if (!fsm.initialState) {
      fsm.initialState = newState.id;
      newState.isInitial = true;
    }

    return id;
  }

  function removeState(stateId: string) {
    if (!currentFSM.value) return;
    snapshotHistory();

    currentFSM.value.states = currentFSM.value.states.filter((state) => state.id !== stateId);
    currentFSM.value.transitions = currentFSM.value.transitions.filter(
      (transition) => transition.from !== stateId && transition.to !== stateId,
    );

    if (currentFSM.value.initialState === stateId) {
      const nextInitial = currentFSM.value.states[0]?.id ?? "";
      currentFSM.value.initialState = nextInitial;
      currentFSM.value.states.forEach((state) => {
        state.isInitial = state.id === nextInitial;
      });
    }

    if (selectedStateId.value === stateId) {
      selectedStateId.value = null;
    }
  }

  function updateState(stateId: string, updates: Partial<FSMState>) {
    if (!currentFSM.value) return;
    snapshotHistory();

    const state = currentFSM.value.states.find((item) => item.id === stateId);
    if (!state) return;

    Object.assign(state, updates);
    state.outputs = syncNumericRecord(state.outputs, currentFSM.value.outputs);

    if (updates.isInitial === true) {
      currentFSM.value.states.forEach((item) => {
        item.isInitial = item.id === stateId;
      });
      currentFSM.value.initialState = stateId;
    } else if (updates.isInitial === false && currentFSM.value.initialState === stateId) {
      currentFSM.value.initialState = "";
    }
  }

  function moveState(stateId: string, position: { x: number; y: number }) {
    if (!currentFSM.value) return;
    const state = currentFSM.value.states.find((item) => item.id === stateId);
    if (!state) return;
    state.position = position;
  }

  function addTransition(transition: Partial<FSMTransition>): string {
    ensureFSM();
    snapshotHistory();

    const fsm = currentFSM.value!;
    const id = getNextId(
      "T",
      fsm.transitions.map((item) => item.id),
    );
    const newTransition: FSMTransition = {
      id,
      from: transition.from || "",
      to: transition.to || "",
      inputs: syncMixedRecord(transition.inputs, fsm.inputs),
      outputs: syncNumericRecord(transition.outputs, fsm.outputs),
      label: transition.label,
    };

    fsm.transitions.push(newTransition);
    return id;
  }

  function removeTransition(transitionId: string) {
    if (!currentFSM.value) return;
    snapshotHistory();

    currentFSM.value.transitions = currentFSM.value.transitions.filter(
      (transition) => transition.id !== transitionId,
    );

    if (selectedTransitionId.value === transitionId) {
      selectedTransitionId.value = null;
    }
  }

  function updateTransition(transitionId: string, updates: Partial<FSMTransition>) {
    if (!currentFSM.value) return;
    snapshotHistory();

    const transition = currentFSM.value.transitions.find((item) => item.id === transitionId);
    if (!transition) return;

    Object.assign(transition, updates);
    transition.inputs = syncMixedRecord(transition.inputs, currentFSM.value.inputs);
    transition.outputs = syncNumericRecord(transition.outputs, currentFSM.value.outputs);
  }

  function updateMachineConfig(
    updates: Partial<
      Pick<FSMDefinition, "name" | "type" | "encoding" | "inputs" | "outputs">
    >,
  ) {
    if (!currentFSM.value) return;
    snapshotHistory();

    const fsm = currentFSM.value;

    if (updates.name !== undefined) {
      fsm.name = updates.name.trim() || "New FSM";
    }
    if (updates.type !== undefined) {
      fsm.type = updates.type;
    }
    if (updates.encoding !== undefined) {
      fsm.encoding = updates.encoding;
    }
    if (updates.inputs !== undefined) {
      fsm.inputs = normalizeSignalList(updates.inputs, DEFAULT_INPUTS);
      fsm.transitions = fsm.transitions.map((transition) => ({
        ...transition,
        inputs: syncMixedRecord(transition.inputs, fsm.inputs),
      }));
    }
    if (updates.outputs !== undefined) {
      fsm.outputs = normalizeSignalList(updates.outputs, DEFAULT_OUTPUTS);
      fsm.states = fsm.states.map((state) => ({
        ...state,
        outputs: syncNumericRecord(state.outputs, fsm.outputs),
      }));
      fsm.transitions = fsm.transitions.map((transition) => ({
        ...transition,
        outputs: syncNumericRecord(transition.outputs, fsm.outputs),
      }));
    }
  }

  function togglePanel() {
    isPanelVisible.value = !isPanelVisible.value;
  }

  function showPanel() {
    isPanelVisible.value = true;
  }

  function hidePanel() {
    isPanelVisible.value = false;
  }

  function selectState(stateId: string | null) {
    selectedStateId.value = stateId;
    selectedTransitionId.value = null;
  }

  function selectTransition(transitionId: string | null) {
    selectedTransitionId.value = transitionId;
    selectedStateId.value = null;
  }

  function setEncoding(encoding: StateEncoding) {
    updateMachineConfig({ encoding });
  }

  function clearFSM() {
    currentFSM.value = null;
    clearSelections();
    undoStack.value = [];
    redoStack.value = [];
  }

  function undo() {
    if (!currentFSM.value || undoStack.value.length === 0) return false;

    redoStack.value.push(JSON.stringify(currentFSM.value));
    const previousState = undoStack.value.pop();
    if (!previousState) return false;

    currentFSM.value = JSON.parse(previousState);
    clearSelections();
    return true;
  }

  function redo() {
    if (!currentFSM.value || redoStack.value.length === 0) return false;

    undoStack.value.push(JSON.stringify(currentFSM.value));
    const nextState = redoStack.value.pop();
    if (!nextState) return false;

    currentFSM.value = JSON.parse(nextState);
    clearSelections();
    return true;
  }

  function clearHistory() {
    undoStack.value = [];
    redoStack.value = [];
  }

  function loadSequenceDetectorTemplate() {
    replaceFSM({
      name: "Sequence_Detector_101",
      type: "MEALY",
      states: [
        {
          id: "S0",
          label: "S0",
          isInitial: true,
          isFinal: false,
          position: { x: 180, y: 180 },
          outputs: {},
        },
        {
          id: "S1",
          label: "S1",
          isInitial: false,
          isFinal: false,
          position: { x: 360, y: 180 },
          outputs: {},
        },
        {
          id: "S2",
          label: "S2",
          isInitial: false,
          isFinal: false,
          position: { x: 540, y: 180 },
          outputs: {},
        },
      ],
      transitions: [
        { id: "T0", from: "S0", to: "S0", inputs: { X: 0 }, outputs: { Z: 0 }, label: "0/0" },
        { id: "T1", from: "S0", to: "S1", inputs: { X: 1 }, outputs: { Z: 0 }, label: "1/0" },
        { id: "T2", from: "S1", to: "S1", inputs: { X: 1 }, outputs: { Z: 0 }, label: "1/0" },
        { id: "T3", from: "S1", to: "S2", inputs: { X: 0 }, outputs: { Z: 0 }, label: "0/0" },
        { id: "T4", from: "S2", to: "S0", inputs: { X: 0 }, outputs: { Z: 0 }, label: "0/0" },
        { id: "T5", from: "S2", to: "S1", inputs: { X: 1 }, outputs: { Z: 1 }, label: "1/1" },
      ],
      inputs: ["X"],
      outputs: ["Z"],
      initialState: "S0",
      encoding: "BINARY",
    });
  }

  function loadTrafficLightTemplate() {
    replaceFSM({
      name: "Traffic_Light",
      type: "MOORE",
      states: [
        {
          id: "S0",
          label: "GREEN",
          isInitial: true,
          isFinal: false,
          position: { x: 180, y: 140 },
          outputs: { G: 1, Y: 0, R: 0 },
        },
        {
          id: "S1",
          label: "YELLOW",
          isInitial: false,
          isFinal: false,
          position: { x: 380, y: 140 },
          outputs: { G: 0, Y: 1, R: 0 },
        },
        {
          id: "S2",
          label: "RED",
          isInitial: false,
          isFinal: false,
          position: { x: 380, y: 320 },
          outputs: { G: 0, Y: 0, R: 1 },
        },
        {
          id: "S3",
          label: "RED_YELLOW",
          isInitial: false,
          isFinal: false,
          position: { x: 180, y: 320 },
          outputs: { G: 0, Y: 1, R: 1 },
        },
      ],
      transitions: [
        { id: "T0", from: "S0", to: "S1", inputs: { TIMER: 1 }, outputs: {}, label: "TIMER" },
        { id: "T1", from: "S0", to: "S0", inputs: { TIMER: 0 }, outputs: {}, label: "!TIMER" },
        { id: "T2", from: "S1", to: "S2", inputs: { TIMER: 1 }, outputs: {}, label: "TIMER" },
        { id: "T3", from: "S1", to: "S1", inputs: { TIMER: 0 }, outputs: {}, label: "!TIMER" },
        { id: "T4", from: "S2", to: "S3", inputs: { TIMER: 1 }, outputs: {}, label: "TIMER" },
        { id: "T5", from: "S2", to: "S2", inputs: { TIMER: 0 }, outputs: {}, label: "!TIMER" },
        { id: "T6", from: "S3", to: "S0", inputs: { TIMER: 1 }, outputs: {}, label: "TIMER" },
        { id: "T7", from: "S3", to: "S3", inputs: { TIMER: 0 }, outputs: {}, label: "!TIMER" },
      ],
      inputs: ["TIMER"],
      outputs: ["G", "Y", "R"],
      initialState: "S0",
      encoding: "GRAY",
    });
  }

  function loadCounter2BitTemplate() {
    replaceFSM({
      name: "2Bit_Counter",
      type: "MOORE",
      states: [
        {
          id: "S0",
          label: "00",
          isInitial: true,
          isFinal: false,
          position: { x: 180, y: 140 },
          outputs: { Q1: 0, Q0: 0 },
        },
        {
          id: "S1",
          label: "01",
          isInitial: false,
          isFinal: false,
          position: { x: 380, y: 140 },
          outputs: { Q1: 0, Q0: 1 },
        },
        {
          id: "S2",
          label: "10",
          isInitial: false,
          isFinal: false,
          position: { x: 380, y: 320 },
          outputs: { Q1: 1, Q0: 0 },
        },
        {
          id: "S3",
          label: "11",
          isInitial: false,
          isFinal: false,
          position: { x: 180, y: 320 },
          outputs: { Q1: 1, Q0: 1 },
        },
      ],
      transitions: [
        { id: "T0", from: "S0", to: "S1", inputs: { EN: 1 }, outputs: {}, label: "EN" },
        { id: "T1", from: "S0", to: "S0", inputs: { EN: 0 }, outputs: {}, label: "!EN" },
        { id: "T2", from: "S1", to: "S2", inputs: { EN: 1 }, outputs: {}, label: "EN" },
        { id: "T3", from: "S1", to: "S1", inputs: { EN: 0 }, outputs: {}, label: "!EN" },
        { id: "T4", from: "S2", to: "S3", inputs: { EN: 1 }, outputs: {}, label: "EN" },
        { id: "T5", from: "S2", to: "S2", inputs: { EN: 0 }, outputs: {}, label: "!EN" },
        { id: "T6", from: "S3", to: "S0", inputs: { EN: 1 }, outputs: {}, label: "EN" },
        { id: "T7", from: "S3", to: "S3", inputs: { EN: 0 }, outputs: {}, label: "!EN" },
      ],
      inputs: ["EN"],
      outputs: ["Q1", "Q0"],
      initialState: "S0",
      encoding: "BINARY",
    });
  }

  function loadTemplate(templateName: string) {
    switch (templateName) {
      case "sequence_detector":
        loadSequenceDetectorTemplate();
        break;
      case "traffic_light":
        loadTrafficLightTemplate();
        break;
      case "counter_2bit":
        loadCounter2BitTemplate();
        break;
      default:
        createNewFSM("New FSM");
    }
  }

  function saveFSMToJSON(): string | null {
    if (!currentFSM.value) return null;
    return JSON.stringify(currentFSM.value, null, 2);
  }

  function loadFSMFromJSON(json: string): boolean {
    try {
      const fsm = JSON.parse(json) as FSMDefinition;

      if (!fsm.name || !Array.isArray(fsm.states) || !Array.isArray(fsm.transitions)) {
        throw new Error("Invalid FSM structure");
      }

      replaceFSM({
        ...fsm,
        inputs: normalizeSignalList(fsm.inputs ?? [], DEFAULT_INPUTS),
        outputs: normalizeSignalList(fsm.outputs ?? [], DEFAULT_OUTPUTS),
      });
      return true;
    } catch (error) {
      console.error("Failed to load FSM:", error);
      return false;
    }
  }

  function getAvailableTemplates() {
    return [
      {
        id: "sequence_detector",
        name: "Sequence Detector (101)",
        description: "Mealy machine detecting pattern 101",
      },
      {
        id: "traffic_light",
        name: "Traffic Light Controller",
        description: "Moore machine with 4 light states",
      },
      {
        id: "counter_2bit",
        name: "2-Bit Counter",
        description: "Moore machine counting 0-3",
      },
    ];
  }

  return {
    currentFSM,
    isPanelVisible,
    selectedStateId,
    selectedTransitionId,
    isEditMode,
    selectedState,
    selectedTransition,
    canUndo,
    canRedo,
    snapshotHistory,
    createNewFSM,
    addState,
    removeState,
    updateState,
    moveState,
    addTransition,
    removeTransition,
    updateTransition,
    updateMachineConfig,
    togglePanel,
    showPanel,
    hidePanel,
    selectState,
    selectTransition,
    setEncoding,
    clearFSM,
    undo,
    redo,
    clearHistory,
    loadTemplate,
    getAvailableTemplates,
    saveFSMToJSON,
    loadFSMFromJSON,
  };
});
