const FSM_TRANSITION_ID_PREFIX = "fsm_transition";

let fallbackTransitionIdCounter = 0;

function generateTransitionId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  fallbackTransitionIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackTransitionIdCounter.toString(36)}`;
}

function normalizeOptionalToken(value: string | null | undefined) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalizedValue = value.trim();
  return normalizedValue.length > 0 ? normalizedValue : null;
}

function normalizeReference(reference: string, label: string) {
  const normalizedReference = reference.trim();

  if (!normalizedReference) {
    throw new Error(`FSM transition ${label} reference cannot be empty.`);
  }

  return normalizedReference;
}

export interface FSMTransitionSnapshot {
  id: string;
  from: string;
  to: string;
  input: string | null;
  output: string | null;
  metadata: Record<string, unknown>;
}

export interface FSMTransitionOptions {
  id?: string;
  from: string;
  to: string;
  input?: string | null;
  output?: string | null;
  metadata?: Record<string, unknown>;
}

export interface FSMTransitionPatch {
  from?: string;
  to?: string;
  input?: string | null;
  output?: string | null;
  metadata?: Record<string, unknown>;
}

export default class FSMTransition {
  readonly id: string;

  from: string;

  to: string;

  input: string | null;

  output: string | null;

  metadata: Record<string, unknown>;

  constructor(options: FSMTransitionOptions) {
    this.id = options.id ?? generateTransitionId(FSM_TRANSITION_ID_PREFIX);
    this.from = normalizeReference(options.from, "source");
    this.to = normalizeReference(options.to, "destination");
    this.input = normalizeOptionalToken(options.input);
    this.output = normalizeOptionalToken(options.output);
    this.metadata = { ...(options.metadata ?? {}) };
  }

  get isSelfLoop() {
    return this.from === this.to;
  }

  get hasAssignedInput() {
    return typeof this.input === "string" && this.input.length > 0;
  }

  get hasAssignedOutput() {
    return typeof this.output === "string" && this.output.length > 0;
  }

  setInput(input: string | null | undefined) {
    this.input = normalizeOptionalToken(input);
    return this;
  }

  setOutput(output: string | null | undefined) {
    this.output = normalizeOptionalToken(output);
    return this;
  }

  retarget(from: string, to: string) {
    this.from = normalizeReference(from, "source");
    this.to = normalizeReference(to, "destination");
    return this;
  }

  update(patch: FSMTransitionPatch) {
    if (patch.from !== undefined || patch.to !== undefined) {
      this.retarget(patch.from ?? this.from, patch.to ?? this.to);
    }

    if (patch.input !== undefined) {
      this.setInput(patch.input);
    }

    if (patch.output !== undefined) {
      this.setOutput(patch.output);
    }

    if (patch.metadata !== undefined) {
      this.metadata = {
        ...this.metadata,
        ...patch.metadata,
      };
    }

    return this;
  }

  toDisplayLabel(includeOutput = false) {
    const inputLabel = this.input ?? "";

    if (!includeOutput || !this.output) {
      return inputLabel;
    }

    return `${inputLabel} / ${this.output}`;
  }

  clone(overrides: Partial<FSMTransitionSnapshot> = {}) {
    const snapshot = this.toJSON();
    const metadata = {
      ...snapshot.metadata,
      ...(overrides.metadata ?? {}),
    };

    return new FSMTransition({
      ...snapshot,
      ...overrides,
      metadata,
      from: overrides.from ?? snapshot.from,
      to: overrides.to ?? snapshot.to,
    });
  }

  toJSON(): FSMTransitionSnapshot {
    return {
      id: this.id,
      from: this.from,
      to: this.to,
      input: this.input,
      output: this.output,
      metadata: { ...this.metadata },
    };
  }

  static fromJSON(snapshot: FSMTransitionSnapshot) {
    return new FSMTransition(snapshot);
  }
}
