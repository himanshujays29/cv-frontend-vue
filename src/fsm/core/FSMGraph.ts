import FSMState, { FSMStateOptions, FSMStatePatch, FSMStateSnapshot } from "./FSMState";
import FSMTransition, {
  FSMTransitionOptions,
  FSMTransitionPatch,
  FSMTransitionSnapshot,
} from "./FSMTransition";

const FSM_GRAPH_ID_PREFIX = "fsm_graph";
const DEFAULT_GRAPH_VERSION = "1.0";
const AUTO_STATE_NAME_PREFIX = "q";

let fallbackGraphIdCounter = 0;

function generateGraphId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  fallbackGraphIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackGraphIdCounter.toString(36)}`;
}

function normalizeMachineType(machineType: FSMMachineType) {
  if (FSM_MACHINE_TYPES.includes(machineType)) {
    return machineType;
  }

  throw new Error(`Unsupported FSM machine type: ${machineType}`);
}

function createTimestamp() {
  return new Date().toISOString();
}

function normalizeInputToken(input: string | null) {
  return input ?? "";
}

function cloneSetMap(source: Map<string, Set<string>>) {
  return new Map(Array.from(source.entries(), ([key, values]) => [key, new Set(values)]));
}

function cloneNestedSetMap(source: Map<string, Map<string, Set<string>>>) {
  return new Map(
    Array.from(source.entries(), ([outerKey, innerMap]) => [
      outerKey,
      new Map(Array.from(innerMap.entries(), ([innerKey, values]) => [innerKey, new Set(values)])),
    ]),
  );
}

type AddEntityOptions = {
  touchMetadata?: boolean;
};

export type FSMMachineType = "moore" | "mealy" | "dfa" | "nfa" | "pda" | "tm";

export const FSM_MACHINE_TYPES: FSMMachineType[] = [
  "moore",
  "mealy",
  "dfa",
  "nfa",
  "pda",
  "tm",
];

export interface FSMGraphMetadata {
  createdAt: string;
  updatedAt: string;
  version: string;
  graphId?: string;
  [key: string]: unknown;
}

export interface FSMTransitionConflict {
  stateId: string;
  input: string | null;
  transitionIds: string[];
}

export interface FSMMissingTransitionCoverage {
  stateId: string;
  missingInputs: string[];
}

export interface FSMGraphSnapshot {
  type: FSMMachineType;
  states: FSMStateSnapshot[];
  transitions: FSMTransitionSnapshot[];
  alphabet: string[];
  metadata: FSMGraphMetadata;
}

export interface FSMGraphOptions {
  id?: string;
  machineType?: FSMMachineType;
  states?: Array<FSMState | FSMStateOptions | FSMStateSnapshot>;
  transitions?: Array<FSMTransition | FSMTransitionOptions | FSMTransitionSnapshot>;
  metadata?: Partial<FSMGraphMetadata>;
}

export default class FSMGraph {
  readonly id: string;

  machineType: FSMMachineType;

  metadata: FSMGraphMetadata;

  private statesById: Map<string, FSMState>;

  private transitionsById: Map<string, FSMTransition>;

  private outgoingTransitionIds: Map<string, Set<string>>;

  private incomingTransitionIds: Map<string, Set<string>>;

  private transitionIdsBySourceInput: Map<string, Map<string, Set<string>>>;

  private stateNameSequence: number;

  constructor(options: FSMGraphOptions = {}) {
    this.id = options.id ?? options.metadata?.graphId ?? generateGraphId(FSM_GRAPH_ID_PREFIX);
    this.machineType = normalizeMachineType(options.machineType ?? "moore");
    this.statesById = new Map();
    this.transitionsById = new Map();
    this.outgoingTransitionIds = new Map();
    this.incomingTransitionIds = new Map();
    this.transitionIdsBySourceInput = new Map();
    this.stateNameSequence = 0;

    const now = createTimestamp();
    this.metadata = {
      createdAt: options.metadata?.createdAt ?? now,
      updatedAt: options.metadata?.updatedAt ?? now,
      version: options.metadata?.version ?? DEFAULT_GRAPH_VERSION,
      graphId: this.id,
      ...(options.metadata ?? {}),
    };

    for (const stateLike of options.states ?? []) {
      this.addState(stateLike, { touchMetadata: false });
    }

    for (const transitionLike of options.transitions ?? []) {
      this.addTransition(transitionLike, { touchMetadata: false });
    }
  }

  get stateCount() {
    return this.statesById.size;
  }

  get transitionCount() {
    return this.transitionsById.size;
  }

  get states() {
    return this.listStates();
  }

  get transitions() {
    return this.listTransitions();
  }

  setMachineType(machineType: FSMMachineType) {
    this.machineType = normalizeMachineType(machineType);
    this.touchMetadata();
    return this;
  }

  listStates() {
    return Array.from(this.statesById.values());
  }

  listTransitions() {
    return Array.from(this.transitionsById.values());
  }

  hasState(stateId: string) {
    return this.statesById.has(stateId);
  }

  hasTransition(transitionId: string) {
    return this.transitionsById.has(transitionId);
  }

  getState(stateId: string) {
    return this.statesById.get(stateId);
  }

  getTransition(transitionId: string) {
    return this.transitionsById.get(transitionId);
  }

  getStateByName(name: string) {
    const normalizedName = name.trim();

    for (const state of this.statesById.values()) {
      if (state.name === normalizedName) {
        return state;
      }
    }

    return undefined;
  }

  getInitialState() {
    return this.listStates().find((state) => state.isInitial);
  }

  getInitialStates() {
    return this.listStates().filter((state) => state.isInitial);
  }

  getFinalStates() {
    return this.listStates().filter((state) => state.isFinal);
  }

  isStateNameAvailable(name: string, excludeStateId?: string) {
    const normalizedName = name.trim();

    if (!normalizedName) {
      return false;
    }

    for (const state of this.statesById.values()) {
      if (state.name === normalizedName && state.id !== excludeStateId) {
        return false;
      }
    }

    return true;
  }

  generateStateName(prefix = AUTO_STATE_NAME_PREFIX) {
    let candidateIndex = this.stateNameSequence;
    let candidateName = `${prefix}${candidateIndex}`;

    while (!this.isStateNameAvailable(candidateName)) {
      candidateIndex += 1;
      candidateName = `${prefix}${candidateIndex}`;
    }

    this.stateNameSequence = candidateIndex + 1;
    return candidateName;
  }

  createState(options: Omit<FSMStateOptions, "name"> & { name?: string } = {}) {
    const state = new FSMState({
      ...options,
      name: options.name ?? this.generateStateName(),
    });

    return this.addState(state);
  }

  addState(
    stateLike: FSMState | FSMStateOptions | FSMStateSnapshot,
    options: AddEntityOptions = {},
  ) {
    const state = stateLike instanceof FSMState ? stateLike.clone() : new FSMState(stateLike);

    if (this.statesById.has(state.id)) {
      throw new Error(`FSM state with id "${state.id}" already exists.`);
    }

    if (!this.isStateNameAvailable(state.name)) {
      throw new Error(`FSM state name "${state.name}" is already in use.`);
    }

    if (state.isInitial) {
      for (const existingState of this.statesById.values()) {
        existingState.setInitial(false);
      }
    }

    this.statesById.set(state.id, state);
    this.ensureStateBuckets(state.id);
    this.syncStateNameSequence(state.name);

    if (options.touchMetadata !== false) {
      this.touchMetadata();
    }

    return state;
  }

  updateState(stateId: string, patch: FSMStatePatch) {
    const state = this.requireState(stateId);

    if (patch.name !== undefined && patch.name.trim() !== state.name) {
      this.ensureStateNameAvailable(patch.name, state.id);
    }

    if (patch.isInitial === true) {
      this.setInitialState(stateId);
    }

    state.update({
      ...patch,
      isInitial: patch.isInitial === true ? true : patch.isInitial,
    });

    if (patch.name !== undefined) {
      this.syncStateNameSequence(state.name);
    }

    if (patch.isInitial === true) {
      for (const siblingState of this.statesById.values()) {
        if (siblingState.id !== state.id) {
          siblingState.setInitial(false);
        }
      }
    }

    this.touchMetadata();
    return state;
  }

  renameState(stateId: string, nextName: string) {
    const state = this.requireState(stateId);

    if (state.name === nextName.trim()) {
      return state;
    }

    this.ensureStateNameAvailable(nextName, state.id);
    state.rename(nextName);
    this.syncStateNameSequence(state.name);
    this.touchMetadata();
    return state;
  }

  setInitialState(stateId: string | null) {
    if (stateId !== null) {
      this.requireState(stateId);
    }

    for (const state of this.statesById.values()) {
      state.setInitial(state.id === stateId);
    }

    this.touchMetadata();
    return stateId ? this.getState(stateId) : undefined;
  }

  removeState(stateId: string) {
    const state = this.statesById.get(stateId);

    if (!state) {
      return undefined;
    }

    const relatedTransitionIds = new Set([
      ...(this.outgoingTransitionIds.get(stateId) ?? []),
      ...(this.incomingTransitionIds.get(stateId) ?? []),
    ]);

    for (const transitionId of relatedTransitionIds) {
      this.removeTransition(transitionId, { touchMetadata: false });
    }

    this.statesById.delete(stateId);
    this.outgoingTransitionIds.delete(stateId);
    this.incomingTransitionIds.delete(stateId);
    this.transitionIdsBySourceInput.delete(stateId);
    this.touchMetadata();

    return state;
  }

  clear() {
    this.statesById.clear();
    this.transitionsById.clear();
    this.outgoingTransitionIds.clear();
    this.incomingTransitionIds.clear();
    this.transitionIdsBySourceInput.clear();
    this.stateNameSequence = 0;
    this.touchMetadata();
    return this;
  }

  createTransition(options: FSMTransitionOptions) {
    const transition = new FSMTransition(options);
    return this.addTransition(transition);
  }

  addTransition(
    transitionLike: FSMTransition | FSMTransitionOptions | FSMTransitionSnapshot,
    options: AddEntityOptions = {},
  ) {
    const transition =
      transitionLike instanceof FSMTransition
        ? transitionLike.clone()
        : new FSMTransition(transitionLike);

    if (this.transitionsById.has(transition.id)) {
      throw new Error(`FSM transition with id "${transition.id}" already exists.`);
    }

    this.requireState(transition.from);
    this.requireState(transition.to);

    this.transitionsById.set(transition.id, transition);
    this.indexTransition(transition);

    if (options.touchMetadata !== false) {
      this.touchMetadata();
    }

    return transition;
  }

  updateTransition(transitionId: string, patch: FSMTransitionPatch) {
    const transition = this.requireTransition(transitionId);
    const nextFrom = patch.from ?? transition.from;
    const nextTo = patch.to ?? transition.to;

    this.requireState(nextFrom);
    this.requireState(nextTo);

    this.deindexTransition(transition);
    transition.update({
      ...patch,
      from: nextFrom,
      to: nextTo,
    });
    this.indexTransition(transition);
    this.touchMetadata();

    return transition;
  }

  removeTransition(transitionId: string, options: AddEntityOptions = {}) {
    const transition = this.transitionsById.get(transitionId);

    if (!transition) {
      return undefined;
    }

    this.deindexTransition(transition);
    this.transitionsById.delete(transitionId);

    if (options.touchMetadata !== false) {
      this.touchMetadata();
    }

    return transition;
  }

  getOutgoingTransitions(stateId: string) {
    return this.getTransitionsFromIdSet(this.outgoingTransitionIds.get(stateId));
  }

  getIncomingTransitions(stateId: string) {
    return this.getTransitionsFromIdSet(this.incomingTransitionIds.get(stateId));
  }

  getTransitionsForInput(stateId: string, input: string | null) {
    const groupedTransitions = this.transitionIdsBySourceInput.get(stateId);

    if (!groupedTransitions) {
      return [];
    }

    return this.getTransitionsFromIdSet(groupedTransitions.get(normalizeInputToken(input)));
  }

  getAlphabet(options: { includeEmpty?: boolean } = {}) {
    const alphabet = new Set<string>();

    for (const transition of this.transitionsById.values()) {
      if (transition.input === null && !options.includeEmpty) {
        continue;
      }

      alphabet.add(transition.input ?? "");
    }

    return Array.from(alphabet);
  }

  findDuplicateTransitionGroups() {
    const conflicts: FSMTransitionConflict[] = [];

    for (const [stateId, inputGroups] of this.transitionIdsBySourceInput.entries()) {
      for (const [inputToken, transitionIds] of inputGroups.entries()) {
        if (transitionIds.size > 1) {
          conflicts.push({
            stateId,
            input: inputToken === "" ? null : inputToken,
            transitionIds: Array.from(transitionIds),
          });
        }
      }
    }

    return conflicts;
  }

  getMissingTransitionCoverage(alphabet = this.getAlphabet()) {
    const missingCoverage: FSMMissingTransitionCoverage[] = [];

    for (const state of this.statesById.values()) {
      const missingInputs = alphabet.filter(
        (inputToken) => this.getTransitionsForInput(state.id, inputToken).length === 0,
      );

      if (missingInputs.length > 0) {
        missingCoverage.push({
          stateId: state.id,
          missingInputs,
        });
      }
    }

    return missingCoverage;
  }

  hasCompleteTransitionCoverage(alphabet = this.getAlphabet()) {
    return this.getMissingTransitionCoverage(alphabet).length === 0;
  }

  isDeterministic() {
    return this.findDuplicateTransitionGroups().length === 0;
  }

  toSnapshot(): FSMGraphSnapshot {
    return {
      type: this.machineType,
      states: this.listStates().map((state) => state.toJSON()),
      transitions: this.listTransitions().map((transition) => transition.toJSON()),
      alphabet: this.getAlphabet(),
      metadata: {
        ...this.metadata,
        graphId: this.id,
      },
    };
  }

  toJSON() {
    return this.toSnapshot();
  }

  clone() {
    return FSMGraph.fromSnapshot(this.toSnapshot());
  }

  replaceWithSnapshot(snapshot: FSMGraphSnapshot) {
    const restoredGraph = FSMGraph.fromSnapshot(snapshot);

    this.machineType = restoredGraph.machineType;
    this.metadata = {
      ...restoredGraph.metadata,
      graphId: this.id,
    };
    this.statesById = new Map(restoredGraph.statesById);
    this.transitionsById = new Map(restoredGraph.transitionsById);
    this.outgoingTransitionIds = cloneSetMap(restoredGraph.outgoingTransitionIds);
    this.incomingTransitionIds = cloneSetMap(restoredGraph.incomingTransitionIds);
    this.transitionIdsBySourceInput = cloneNestedSetMap(restoredGraph.transitionIdsBySourceInput);
    this.stateNameSequence = restoredGraph.stateNameSequence;

    return this;
  }

  static fromSnapshot(snapshot: FSMGraphSnapshot) {
    return new FSMGraph({
      id: snapshot.metadata.graphId,
      machineType: snapshot.type,
      states: snapshot.states,
      transitions: snapshot.transitions,
      metadata: snapshot.metadata,
    });
  }

  private ensureStateBuckets(stateId: string) {
    if (!this.outgoingTransitionIds.has(stateId)) {
      this.outgoingTransitionIds.set(stateId, new Set());
    }

    if (!this.incomingTransitionIds.has(stateId)) {
      this.incomingTransitionIds.set(stateId, new Set());
    }

    if (!this.transitionIdsBySourceInput.has(stateId)) {
      this.transitionIdsBySourceInput.set(stateId, new Map());
    }
  }

  private ensureStateNameAvailable(name: string, excludeStateId?: string) {
    if (!this.isStateNameAvailable(name, excludeStateId)) {
      throw new Error(`FSM state name "${name.trim()}" is already in use.`);
    }
  }

  private syncStateNameSequence(name: string) {
    const autoNameMatch = new RegExp(`^${AUTO_STATE_NAME_PREFIX}(\\d+)$`).exec(name);

    if (!autoNameMatch) {
      return;
    }

    const nextSequenceValue = Number(autoNameMatch[1]) + 1;

    if (Number.isFinite(nextSequenceValue)) {
      this.stateNameSequence = Math.max(this.stateNameSequence, nextSequenceValue);
    }
  }

  private requireState(stateId: string) {
    const state = this.statesById.get(stateId);

    if (!state) {
      throw new Error(`FSM state "${stateId}" does not exist.`);
    }

    return state;
  }

  private requireTransition(transitionId: string) {
    const transition = this.transitionsById.get(transitionId);

    if (!transition) {
      throw new Error(`FSM transition "${transitionId}" does not exist.`);
    }

    return transition;
  }

  private indexTransition(transition: FSMTransition) {
    this.ensureStateBuckets(transition.from);
    this.ensureStateBuckets(transition.to);

    this.outgoingTransitionIds.get(transition.from)?.add(transition.id);
    this.incomingTransitionIds.get(transition.to)?.add(transition.id);

    const inputKey = normalizeInputToken(transition.input);
    const sourceInputGroups = this.transitionIdsBySourceInput.get(transition.from);

    if (!sourceInputGroups?.has(inputKey)) {
      sourceInputGroups?.set(inputKey, new Set());
    }

    sourceInputGroups?.get(inputKey)?.add(transition.id);
  }

  private deindexTransition(transition: FSMTransition) {
    this.outgoingTransitionIds.get(transition.from)?.delete(transition.id);
    this.incomingTransitionIds.get(transition.to)?.delete(transition.id);

    const inputKey = normalizeInputToken(transition.input);
    const sourceInputGroups = this.transitionIdsBySourceInput.get(transition.from);
    const groupedTransitions = sourceInputGroups?.get(inputKey);

    groupedTransitions?.delete(transition.id);

    if (groupedTransitions?.size === 0) {
      sourceInputGroups?.delete(inputKey);
    }
  }

  private getTransitionsFromIdSet(transitionIds?: Set<string>) {
    if (!transitionIds) {
      return [];
    }

    const transitions: FSMTransition[] = [];

    for (const transitionId of transitionIds) {
      const transition = this.transitionsById.get(transitionId);

      if (transition) {
        transitions.push(transition);
      }
    }

    return transitions;
  }

  private touchMetadata() {
    this.metadata.updatedAt = createTimestamp();
  }
}
