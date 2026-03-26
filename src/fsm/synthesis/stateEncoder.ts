const DEFAULT_STATE_ID_PREFIX = "state";

export interface StateEncodingOptions<T> {
  getId?: (state: T, index: number) => string;
  minimumBitCount?: number;
}

export interface EncodedState<T> {
  id: string;
  index: number;
  code: string;
  bits: number[];
  state: T;
}

export interface StateEncodingResult<T> {
  bitCount: number;
  size: number;
  states: EncodedState<T>[];
  byId: Map<string, EncodedState<T>>;
  codesById: Map<string, string>;
}

function defaultGetStateId<T>(state: T, index: number) {
  if (typeof state === "string") {
    return state;
  }

  if (
    typeof state === "object" &&
    state !== null &&
    "id" in state &&
    typeof (state as { id?: unknown }).id === "string"
  ) {
    return (state as { id: string }).id;
  }

  return `${DEFAULT_STATE_ID_PREFIX}_${index}`;
}

export function getRequiredStateBits(stateCount: number) {
  if (!Number.isInteger(stateCount) || stateCount < 0) {
    throw new Error("State encoder: stateCount must be a non-negative integer.");
  }

  if (stateCount <= 1) {
    return 0;
  }

  return Math.ceil(Math.log2(stateCount));
}

export function integerToBinaryCode(index: number, bitCount: number) {
  if (!Number.isInteger(index) || index < 0) {
    throw new Error("State encoder: index must be a non-negative integer.");
  }

  if (!Number.isInteger(bitCount) || bitCount < 0) {
    throw new Error("State encoder: bitCount must be a non-negative integer.");
  }

  return bitCount === 0 ? "" : index.toString(2).padStart(bitCount, "0");
}

export function encodeStates<T>(
  states: T[],
  options: StateEncodingOptions<T> = {},
): StateEncodingResult<T> {
  const minimumBitCount = options.minimumBitCount ?? 0;

  if (!Number.isInteger(minimumBitCount) || minimumBitCount < 0) {
    throw new Error("State encoder: minimumBitCount must be a non-negative integer.");
  }

  const getId = options.getId ?? defaultGetStateId<T>;
  const bitCount = Math.max(getRequiredStateBits(states.length), minimumBitCount);
  const encodedStates: EncodedState<T>[] = [];
  const byId = new Map<string, EncodedState<T>>();
  const codesById = new Map<string, string>();

  states.forEach((state, index) => {
    const id = getId(state, index);

    if (!id || !id.trim()) {
      throw new Error("State encoder: each encoded state must resolve to a non-empty id.");
    }

    if (byId.has(id)) {
      throw new Error(`State encoder: duplicate state id "${id}" encountered.`);
    }

    const code = integerToBinaryCode(index, bitCount);
    const encodedState: EncodedState<T> = {
      id,
      index,
      code,
      bits: code === "" ? [] : code.split("").map((bit) => Number(bit)),
      state,
    };

    encodedStates.push(encodedState);
    byId.set(id, encodedState);
    codesById.set(id, code);
  });

  return {
    bitCount,
    size: states.length,
    states: encodedStates,
    byId,
    codesById,
  };
}

export default encodeStates;
