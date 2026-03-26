const FSM_STATE_ID_PREFIX = "fsm_state";

let fallbackStateIdCounter = 0;

function generateStateId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  fallbackStateIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackStateIdCounter.toString(36)}`;
}

function normalizeStateName(name: string) {
  const normalizedName = name.trim();

  if (!normalizedName) {
    throw new Error("FSM state name cannot be empty.");
  }

  return normalizedName;
}

function normalizeOptionalToken(value: string | null | undefined) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalizedValue = value.trim();
  return normalizedValue.length > 0 ? normalizedValue : null;
}

export interface FSMStateSnapshot {
  id: string;
  name: string;
  output: string | null;
  isInitial: boolean;
  isFinal: boolean;
  x: number;
  y: number;
  metadata: Record<string, unknown>;
}

export interface FSMStateOptions {
  id?: string;
  name?: string;
  output?: string | null;
  isInitial?: boolean;
  isFinal?: boolean;
  x?: number;
  y?: number;
  metadata?: Record<string, unknown>;
}

export interface FSMStatePatch {
  name?: string;
  output?: string | null;
  isInitial?: boolean;
  isFinal?: boolean;
  x?: number;
  y?: number;
  metadata?: Record<string, unknown>;
}

export default class FSMState {
  readonly id: string;

  name: string;

  output: string | null;

  isInitial: boolean;

  isFinal: boolean;

  x: number;

  y: number;

  metadata: Record<string, unknown>;

  constructor(options: FSMStateOptions = {}) {
    this.id = options.id ?? generateStateId(FSM_STATE_ID_PREFIX);
    this.name = normalizeStateName(options.name ?? "q0");
    this.output = normalizeOptionalToken(options.output);
    this.isInitial = options.isInitial ?? false;
    this.isFinal = options.isFinal ?? false;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.metadata = { ...(options.metadata ?? {}) };
  }

  get hasOutput() {
    return typeof this.output === "string" && this.output.length > 0;
  }

  get position() {
    return {
      x: this.x,
      y: this.y,
    };
  }

  rename(nextName: string) {
    this.name = normalizeStateName(nextName);
    return this;
  }

  setPosition(x: number, y: number) {
    this.x = x;
    this.y = y;
    return this;
  }

  translate(deltaX: number, deltaY: number) {
    this.x += deltaX;
    this.y += deltaY;
    return this;
  }

  setOutput(output: string | null | undefined) {
    this.output = normalizeOptionalToken(output);
    return this;
  }

  setInitial(force = true) {
    this.isInitial = force;
    return this;
  }

  setFinal(force = true) {
    this.isFinal = force;
    return this;
  }

  update(patch: FSMStatePatch) {
    if (patch.name !== undefined) {
      this.rename(patch.name);
    }

    if (patch.output !== undefined) {
      this.setOutput(patch.output);
    }

    if (patch.isInitial !== undefined) {
      this.setInitial(patch.isInitial);
    }

    if (patch.isFinal !== undefined) {
      this.setFinal(patch.isFinal);
    }

    if (patch.x !== undefined || patch.y !== undefined) {
      this.setPosition(patch.x ?? this.x, patch.y ?? this.y);
    }

    if (patch.metadata !== undefined) {
      this.metadata = {
        ...this.metadata,
        ...patch.metadata,
      };
    }

    return this;
  }

  clone(overrides: Partial<FSMStateSnapshot> = {}) {
    const snapshot = this.toJSON();
    const metadata = {
      ...snapshot.metadata,
      ...(overrides.metadata ?? {}),
    };

    return new FSMState({
      ...snapshot,
      ...overrides,
      metadata,
    });
  }

  toJSON(): FSMStateSnapshot {
    return {
      id: this.id,
      name: this.name,
      output: this.output,
      isInitial: this.isInitial,
      isFinal: this.isFinal,
      x: this.x,
      y: this.y,
      metadata: { ...this.metadata },
    };
  }

  static fromJSON(snapshot: FSMStateSnapshot) {
    return new FSMState(snapshot);
  }
}
