import FSMGraph, {
  FSM_MACHINE_TYPES,
  FSMGraphMetadata,
  FSMGraphSnapshot,
  FSMMachineType,
} from "../core/FSMGraph";
import type { FSMStateSnapshot } from "../core/FSMState";
import type { FSMTransitionSnapshot } from "../core/FSMTransition";

const DEFAULT_IMPORT_VERSION = "1.0";

function createTimestamp() {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function asNonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asNullableString(value: unknown) {
  if (value === null || value === undefined) {
    return null;
  }

  return asNonEmptyString(value);
}

function normalizeMachineType(value: unknown, fallback: FSMMachineType = "moore") {
  if (typeof value !== "string") {
    return fallback;
  }

  return FSM_MACHINE_TYPES.includes(value as FSMMachineType)
    ? (value as FSMMachineType)
    : fallback;
}

function sanitizeAlphabet(tokens: Array<string | null | undefined>) {
  return Array.from(
    new Set(
      tokens
        .filter((token): token is string => typeof token === "string" && token.trim().length > 0)
        .map((token) => token.trim()),
    ),
  ).sort((left, right) => {
    if (left.length !== right.length) {
      return left.length - right.length;
    }

    return left.localeCompare(right);
  });
}

function normalizeMetadata(input: unknown, defaults: Partial<FSMGraphMetadata> = {}) {
  const timestamp = createTimestamp();
  const source = isRecord(input) ? input : {};
  const metadata: FSMGraphMetadata = {
    createdAt: asNonEmptyString(source.createdAt) ?? defaults.createdAt ?? timestamp,
    updatedAt: asNonEmptyString(source.updatedAt) ?? defaults.updatedAt ?? timestamp,
    version: asNonEmptyString(source.version) ?? defaults.version ?? DEFAULT_IMPORT_VERSION,
    graphId: asNonEmptyString(source.graphId) ?? defaults.graphId,
    ...source,
  };

  return metadata;
}

function parseJsonText(source: string) {
  try {
    return JSON.parse(source) as unknown;
  } catch (error) {
    throw new FSMImporterError("FSM import failed: invalid JSON.", [
      {
        code: "invalid-json",
        path: "$",
        message:
          error instanceof Error && error.message
            ? error.message
            : "The provided text could not be parsed as JSON.",
        severity: "error",
      },
    ]);
  }
}

function dedupeIssueKey(issue: FSMImportIssue) {
  return `${issue.severity}:${issue.code}:${issue.path}:${issue.message}`;
}

export type FSMImportIssueSeverity = "error" | "warning";

export interface FSMImportIssue {
  code: string;
  path: string;
  message: string;
  severity: FSMImportIssueSeverity;
}

export interface FSMImportOptions {
  allowedMachineTypes?: FSMMachineType[];
  strictAlphabet?: boolean;
}

export interface FSMImportValidationResult {
  valid: boolean;
  issues: FSMImportIssue[];
  warnings: FSMImportIssue[];
  errors: FSMImportIssue[];
  payload?: FSMGraphSnapshot;
}

export interface CircuitVerseProjectImportResult {
  graph: FSMGraph | null;
  approximation: boolean;
  extractedFrom?: string;
  issues: FSMImportIssue[];
}

export class FSMImporterError extends Error {
  readonly issues: FSMImportIssue[];

  constructor(message: string, issues: FSMImportIssue[]) {
    super(message);
    this.name = "FSMImporterError";
    this.issues = issues;
  }
}

export function validateFSMJsonPayload(
  payload: unknown,
  options: FSMImportOptions = {},
): FSMImportValidationResult {
  const issues: FSMImportIssue[] = [];
  const allowedMachineTypes = options.allowedMachineTypes ?? FSM_MACHINE_TYPES;

  const pushIssue = (
    severity: FSMImportIssueSeverity,
    code: string,
    path: string,
    message: string,
  ) => {
    issues.push({ severity, code, path, message });
  };

  if (!isRecord(payload)) {
    pushIssue("error", "invalid-root", "$", "The FSM payload must be a JSON object.");

    return {
      valid: false,
      issues,
      warnings: [],
      errors: issues,
    };
  }

  const machineType = normalizeMachineType(payload.type);

  if (!allowedMachineTypes.includes(machineType)) {
    pushIssue(
      "error",
      "unsupported-machine-type",
      "$.type",
      `Unsupported machine type "${String(payload.type)}".`,
    );
  }

  if (!Array.isArray(payload.states)) {
    pushIssue("error", "invalid-states", "$.states", "The FSM payload must include a states array.");
  }

  if (!Array.isArray(payload.transitions)) {
    pushIssue(
      "error",
      "invalid-transitions",
      "$.transitions",
      "The FSM payload must include a transitions array.",
    );
  }

  if (issues.some((issue) => issue.severity === "error")) {
    return {
      valid: false,
      issues,
      warnings: issues.filter((issue) => issue.severity === "warning"),
      errors: issues.filter((issue) => issue.severity === "error"),
    };
  }

  const statesInput = payload.states as unknown[];
  const transitionsInput = payload.transitions as unknown[];
  const states: FSMStateSnapshot[] = [];
  const transitions: FSMTransitionSnapshot[] = [];
  const stateIds = new Set<string>();
  const stateNames = new Set<string>();
  const transitionIds = new Set<string>();

  statesInput.forEach((stateLike, index) => {
    const path = `$.states[${index}]`;

    if (!isRecord(stateLike)) {
      pushIssue("error", "invalid-state", path, "Each state must be an object.");
      return;
    }

    const id = asNonEmptyString(stateLike.id);
    const name = asNonEmptyString(stateLike.name);
    const output = asNullableString(stateLike.output);
    const x = stateLike.x;
    const y = stateLike.y;
    const metadata = isRecord(stateLike.metadata) ? stateLike.metadata : {};

    if (!id) {
      pushIssue("error", "invalid-state-id", `${path}.id`, "State id must be a non-empty string.");
    } else if (stateIds.has(id)) {
      pushIssue("error", "duplicate-state-id", `${path}.id`, `Duplicate state id "${id}".`);
    }

    if (!name) {
      pushIssue(
        "error",
        "invalid-state-name",
        `${path}.name`,
        "State name must be a non-empty string.",
      );
    } else if (stateNames.has(name)) {
      pushIssue(
        "error",
        "duplicate-state-name",
        `${path}.name`,
        `Duplicate state name "${name}".`,
      );
    }

    if (!isFiniteNumber(x)) {
      pushIssue("error", "invalid-state-x", `${path}.x`, "State x must be a finite number.");
    }

    if (!isFiniteNumber(y)) {
      pushIssue("error", "invalid-state-y", `${path}.y`, "State y must be a finite number.");
    }

    if (id && name && isFiniteNumber(x) && isFiniteNumber(y)) {
      stateIds.add(id);
      stateNames.add(name);
      states.push({
        id,
        name,
        output,
        isInitial: stateLike.isInitial === true,
        isFinal: stateLike.isFinal === true,
        x,
        y,
        metadata: { ...metadata },
      });
    }
  });

  transitionsInput.forEach((transitionLike, index) => {
    const path = `$.transitions[${index}]`;

    if (!isRecord(transitionLike)) {
      pushIssue("error", "invalid-transition", path, "Each transition must be an object.");
      return;
    }

    const id = asNonEmptyString(transitionLike.id);
    const from = asNonEmptyString(transitionLike.from);
    const to = asNonEmptyString(transitionLike.to);
    const input = asNullableString(transitionLike.input);
    const output = asNullableString(transitionLike.output);
    const metadata = isRecord(transitionLike.metadata) ? transitionLike.metadata : {};

    if (!id) {
      pushIssue(
        "error",
        "invalid-transition-id",
        `${path}.id`,
        "Transition id must be a non-empty string.",
      );
    } else if (transitionIds.has(id)) {
      pushIssue(
        "error",
        "duplicate-transition-id",
        `${path}.id`,
        `Duplicate transition id "${id}".`,
      );
    }

    if (!from) {
      pushIssue(
        "error",
        "invalid-transition-from",
        `${path}.from`,
        "Transition source must be a non-empty string.",
      );
    } else if (!stateIds.has(from)) {
      pushIssue(
        "error",
        "unknown-transition-from",
        `${path}.from`,
        `Transition source "${from}" does not match any imported state id.`,
      );
    }

    if (!to) {
      pushIssue(
        "error",
        "invalid-transition-to",
        `${path}.to`,
        "Transition destination must be a non-empty string.",
      );
    } else if (!stateIds.has(to)) {
      pushIssue(
        "error",
        "unknown-transition-to",
        `${path}.to`,
        `Transition destination "${to}" does not match any imported state id.`,
      );
    }

    if (id && from && to && stateIds.has(from) && stateIds.has(to)) {
      transitionIds.add(id);
      transitions.push({
        id,
        from,
        to,
        input,
        output,
        metadata: { ...metadata },
      });
    }
  });

  const declaredAlphabet = Array.isArray(payload.alphabet)
    ? sanitizeAlphabet(payload.alphabet.map((token) => asNullableString(token)))
    : [];
  const inferredAlphabet = sanitizeAlphabet(transitions.map((transition) => transition.input));

  if (!Array.isArray(payload.alphabet)) {
    pushIssue(
      "warning",
      "missing-alphabet",
      "$.alphabet",
      "No alphabet array was provided; the importer inferred it from transition labels.",
    );
  } else if (options.strictAlphabet && declaredAlphabet.join("|") !== inferredAlphabet.join("|")) {
    pushIssue(
      "error",
      "alphabet-mismatch",
      "$.alphabet",
      "The declared alphabet does not match the transition labels in the imported FSM.",
    );
  } else if (declaredAlphabet.join("|") !== inferredAlphabet.join("|")) {
    pushIssue(
      "warning",
      "alphabet-normalized",
      "$.alphabet",
      "The declared alphabet did not match the transition labels; the importer normalized it.",
    );
  }

  const normalizedAlphabet = inferredAlphabet.length > 0 ? inferredAlphabet : declaredAlphabet;
  const metadata = normalizeMetadata(payload.metadata, {
    version: DEFAULT_IMPORT_VERSION,
  });
  const issueMap = new Map<string, FSMImportIssue>();

  for (const issue of issues) {
    issueMap.set(dedupeIssueKey(issue), issue);
  }

  const dedupedIssues = Array.from(issueMap.values());
  const errors = dedupedIssues.filter((issue) => issue.severity === "error");
  const warnings = dedupedIssues.filter((issue) => issue.severity === "warning");

  if (errors.length > 0) {
    return {
      valid: false,
      issues: dedupedIssues,
      warnings,
      errors,
    };
  }

  return {
    valid: true,
    issues: dedupedIssues,
    warnings,
    errors,
    payload: {
      type: machineType,
      states,
      transitions,
      alphabet: normalizedAlphabet,
      metadata,
    },
  };
}

export function parseFSMJson(
  source: string | Record<string, unknown> | FSMGraphSnapshot,
  options: FSMImportOptions = {},
) {
  const payload = typeof source === "string" ? parseJsonText(source) : source;
  const validation = validateFSMJsonPayload(payload, options);

  if (!validation.valid || !validation.payload) {
    throw new FSMImporterError(
      "FSM import failed: the JSON payload does not match the expected schema.",
      validation.errors,
    );
  }

  return validation.payload;
}

export function importFSMFromJSON(
  source: string | Record<string, unknown> | FSMGraphSnapshot,
  options: FSMImportOptions = {},
) {
  return FSMGraph.fromSnapshot(parseFSMJson(source, options));
}

export async function readTextFromFile(file: File) {
  if (typeof file.text === "function") {
    return file.text();
  }

  if (typeof FileReader === "undefined") {
    throw new Error("FSM import failed: FileReader is not available in this environment.");
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error(`FSM import failed: unable to read "${file.name}" as text.`));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsText(file);
  });
}

export async function importFSMFromFile(file: File, options: FSMImportOptions = {}) {
  const text = await readTextFromFile(file);
  return importFSMFromJSON(text, options);
}

export function extractFSMFromCircuitVerseProject(
  source: string | Record<string, unknown>,
  options: FSMImportOptions = {},
): CircuitVerseProjectImportResult {
  const project = typeof source === "string" ? parseJsonText(source) : source;

  if (!isRecord(project)) {
    return {
      graph: null,
      approximation: true,
      issues: [
        {
          code: "invalid-project-root",
          path: "$",
          message: "The CircuitVerse project payload must be a JSON object.",
          severity: "error",
        },
      ],
    };
  }

  const candidates: Array<{ path: string; value: unknown }> = [
    { path: "$.fsmData", value: project.fsmData },
    { path: "$.fsm_data", value: project.fsm_data },
    { path: "$.metadata.fsmData", value: isRecord(project.metadata) ? project.metadata.fsmData : undefined },
    { path: "$.metadata.fsm_data", value: isRecord(project.metadata) ? project.metadata.fsm_data : undefined },
  ];

  if (Array.isArray(project.scopes)) {
    project.scopes.forEach((scopeLike, index) => {
      if (!isRecord(scopeLike)) {
        return;
      }

      candidates.push(
        { path: `$.scopes[${index}].fsmData`, value: scopeLike.fsmData },
        { path: `$.scopes[${index}].fsm_data`, value: scopeLike.fsm_data },
      );
    });
  }

  for (const candidate of candidates) {
    if (candidate.value === undefined || candidate.value === null) {
      continue;
    }

    try {
      return {
        graph: importFSMFromJSON(
          typeof candidate.value === "string" ? candidate.value : (candidate.value as Record<string, unknown>),
          options,
        ),
        approximation: false,
        extractedFrom: candidate.path,
        issues: [],
      };
    } catch (error) {
      if (error instanceof FSMImporterError) {
        return {
          graph: null,
          approximation: true,
          extractedFrom: candidate.path,
          issues: error.issues,
        };
      }

      throw error;
    }
  }

  return {
    graph: null,
    approximation: true,
    issues: [
      {
        code: "missing-embedded-fsm",
        path: "$",
        message:
          "No embedded FSM metadata was found in the CircuitVerse project. Gate-level reverse engineering is not available yet.",
        severity: "warning",
      },
    ],
  };
}

const fsmImporter = {
  validateFSMJsonPayload,
  parseFSMJson,
  importFSMFromJSON,
  importFSMFromFile,
  readTextFromFile,
  extractFSMFromCircuitVerseProject,
};

export default fsmImporter;
