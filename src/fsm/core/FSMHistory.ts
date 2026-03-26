import FSMGraph, { FSMGraphSnapshot } from "./FSMGraph";

const FSM_HISTORY_ENTRY_ID_PREFIX = "fsm_history_entry";
const FSM_HISTORY_TRANSACTION_ID_PREFIX = "fsm_history_txn";
const DEFAULT_HISTORY_LABEL = "Edit";
const DEFAULT_INITIAL_LABEL = "Initial state";
const DEFAULT_HISTORY_CAPACITY = 200;

let fallbackHistoryIdCounter = 0;

function generateHistoryId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  fallbackHistoryIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackHistoryIdCounter.toString(36)}`;
}

function createTimestamp() {
  return new Date().toISOString();
}

function normalizeHistoryLabel(label: string | undefined, fallback = DEFAULT_HISTORY_LABEL) {
  const normalizedLabel = label?.trim();
  return normalizedLabel && normalizedLabel.length > 0 ? normalizedLabel : fallback;
}

function normalizeCapacity(capacity: number | undefined) {
  if (capacity === undefined) {
    return DEFAULT_HISTORY_CAPACITY;
  }

  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error("FSM history capacity must be a positive integer.");
  }

  return capacity;
}

function cloneHistoryMetadata(metadata: Record<string, unknown> | undefined) {
  return { ...(metadata ?? {}) };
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

export interface FSMHistoryEntry {
  id: string;
  label: string;
  timestamp: string;
  snapshot: FSMGraphSnapshot;
  metadata: Record<string, unknown>;
}

export interface FSMHistoryEntrySummary {
  id: string;
  label: string;
  timestamp: string;
  index: number;
  isCurrent: boolean;
}

export interface FSMHistoryTransaction {
  id: string;
  label: string;
  startedAt: string;
  metadata: Record<string, unknown>;
}

interface FSMHistoryTransactionState extends FSMHistoryTransaction {
  baselineSnapshot: FSMGraphSnapshot;
}

export interface FSMHistoryOptions {
  graph: FSMGraph;
  capacity?: number;
  initialLabel?: string;
  initialMetadata?: Record<string, unknown>;
}

export interface FSMHistoryResetOptions {
  snapshot?: FSMGraphSnapshot;
  label?: string;
  metadata?: Record<string, unknown>;
}

export interface FSMHistoryCommitOptions {
  label?: string;
  metadata?: Record<string, unknown>;
}

export default class FSMHistory {
  readonly graph: FSMGraph;

  private readonly capacity: number;

  private entries: FSMHistoryEntry[];

  private cursor: number;

  private activeTransactionState: FSMHistoryTransactionState | null;

  constructor(options: FSMHistoryOptions) {
    this.graph = options.graph;
    this.capacity = normalizeCapacity(options.capacity);
    this.entries = [];
    this.cursor = 0;
    this.activeTransactionState = null;

    const initialSnapshot = cloneSnapshot(this.graph.toSnapshot());
    this.entries.push(
      this.createEntry(
        initialSnapshot,
        normalizeHistoryLabel(options.initialLabel, DEFAULT_INITIAL_LABEL),
        options.initialMetadata,
      ),
    );
  }

  get size() {
    return this.entries.length;
  }

  get currentIndex() {
    return this.cursor;
  }

  get canUndo() {
    return this.cursor > 0;
  }

  get canRedo() {
    return this.cursor < this.entries.length - 1;
  }

  get undoDepth() {
    return this.cursor;
  }

  get redoDepth() {
    return this.entries.length - this.cursor - 1;
  }

  get currentEntry() {
    return this.cloneEntry(this.entries[this.cursor]);
  }

  get activeTransaction() {
    return this.activeTransactionState ? this.cloneTransaction(this.activeTransactionState) : null;
  }

  listEntries() {
    return this.entries.map((entry, index) => ({
      id: entry.id,
      label: entry.label,
      timestamp: entry.timestamp,
      index,
      isCurrent: index === this.cursor,
    }));
  }

  peekUndo() {
    if (!this.canUndo) {
      return undefined;
    }

    return this.cloneEntry(this.entries[this.cursor - 1]);
  }

  peekRedo() {
    if (!this.canRedo) {
      return undefined;
    }

    return this.cloneEntry(this.entries[this.cursor + 1]);
  }

  capture(label = DEFAULT_HISTORY_LABEL, metadata?: Record<string, unknown>) {
    this.ensureNoActiveTransaction("capture");
    return this.commitCurrentState(label, metadata);
  }

  checkpoint(label = DEFAULT_HISTORY_LABEL, metadata?: Record<string, unknown>) {
    return this.capture(label, metadata);
  }

  beginTransaction(label = DEFAULT_HISTORY_LABEL, metadata?: Record<string, unknown>) {
    this.ensureNoActiveTransaction("begin a new transaction");

    this.activeTransactionState = {
      id: generateHistoryId(FSM_HISTORY_TRANSACTION_ID_PREFIX),
      label: normalizeHistoryLabel(label),
      startedAt: createTimestamp(),
      metadata: cloneHistoryMetadata(metadata),
      baselineSnapshot: cloneSnapshot(this.graph.toSnapshot()),
    };

    return this.cloneTransaction(this.activeTransactionState);
  }

  commitTransaction(options: FSMHistoryCommitOptions = {}) {
    if (!this.activeTransactionState) {
      return undefined;
    }

    const transaction = this.activeTransactionState;
    this.activeTransactionState = null;

    return this.commitCurrentState(options.label ?? transaction.label, {
      ...transaction.metadata,
      ...cloneHistoryMetadata(options.metadata),
    });
  }

  rollbackTransaction() {
    if (!this.activeTransactionState) {
      return undefined;
    }

    const transaction = this.activeTransactionState;
    this.graph.replaceWithSnapshot(cloneSnapshot(transaction.baselineSnapshot));
    this.activeTransactionState = null;

    return this.currentEntry;
  }

  execute<TResult>(
    label: string,
    mutator: (graph: FSMGraph) => TResult,
    metadata?: Record<string, unknown>,
  ) {
    this.beginTransaction(label, metadata);

    try {
      const result = mutator(this.graph);
      const entry = this.commitTransaction();

      return {
        result,
        entry,
      };
    } catch (error) {
      this.rollbackTransaction();
      throw error;
    }
  }

  undo() {
    if (this.activeTransactionState) {
      this.rollbackTransaction();
    }

    if (!this.canUndo) {
      return undefined;
    }

    this.cursor -= 1;
    this.applyEntry(this.entries[this.cursor]);
    return this.currentEntry;
  }

  redo() {
    if (this.activeTransactionState) {
      this.rollbackTransaction();
    }

    if (!this.canRedo) {
      return undefined;
    }

    this.cursor += 1;
    this.applyEntry(this.entries[this.cursor]);
    return this.currentEntry;
  }

  reset(options: FSMHistoryResetOptions = {}) {
    this.activeTransactionState = null;

    if (options.snapshot) {
      this.graph.replaceWithSnapshot(cloneSnapshot(options.snapshot));
    }

    const snapshot = cloneSnapshot(this.graph.toSnapshot());
    const entry = this.createEntry(
      snapshot,
      normalizeHistoryLabel(options.label, DEFAULT_INITIAL_LABEL),
      options.metadata,
    );

    this.entries = [entry];
    this.cursor = 0;

    return this.currentEntry;
  }

  private commitCurrentState(label: string, metadata?: Record<string, unknown>) {
    const snapshot = cloneSnapshot(this.graph.toSnapshot());
    const currentEntry = this.entries[this.cursor];

    if (this.areEquivalentSnapshots(currentEntry.snapshot, snapshot)) {
      return this.cloneEntry(currentEntry);
    }

    const entry = this.createEntry(snapshot, normalizeHistoryLabel(label), metadata);
    this.entries = [...this.entries.slice(0, this.cursor + 1), entry];
    this.cursor = this.entries.length - 1;
    this.trimOverflow();

    return this.cloneEntry(entry);
  }

  private trimOverflow() {
    const overflow = this.entries.length - this.capacity;

    if (overflow <= 0) {
      return;
    }

    this.entries.splice(0, overflow);
    this.cursor = Math.max(0, this.cursor - overflow);
  }

  private applyEntry(entry: FSMHistoryEntry) {
    this.graph.replaceWithSnapshot(cloneSnapshot(entry.snapshot));
  }

  private createEntry(
    snapshot: FSMGraphSnapshot,
    label: string,
    metadata?: Record<string, unknown>,
  ): FSMHistoryEntry {
    return {
      id: generateHistoryId(FSM_HISTORY_ENTRY_ID_PREFIX),
      label,
      timestamp: createTimestamp(),
      snapshot: cloneSnapshot(snapshot),
      metadata: cloneHistoryMetadata(metadata),
    };
  }

  private cloneEntry(entry: FSMHistoryEntry): FSMHistoryEntry {
    return {
      id: entry.id,
      label: entry.label,
      timestamp: entry.timestamp,
      snapshot: cloneSnapshot(entry.snapshot),
      metadata: cloneHistoryMetadata(entry.metadata),
    };
  }

  private cloneTransaction(transaction: FSMHistoryTransaction): FSMHistoryTransaction {
    return {
      id: transaction.id,
      label: transaction.label,
      startedAt: transaction.startedAt,
      metadata: cloneHistoryMetadata(transaction.metadata),
    };
  }

  private areEquivalentSnapshots(left: FSMGraphSnapshot, right: FSMGraphSnapshot) {
    return createSnapshotComparisonKey(left) === createSnapshotComparisonKey(right);
  }

  private ensureNoActiveTransaction(action: string) {
    if (!this.activeTransactionState) {
      return;
    }

    throw new Error(
      `Cannot ${action} while an FSM history transaction is active. Commit or roll it back first.`,
    );
  }
}
