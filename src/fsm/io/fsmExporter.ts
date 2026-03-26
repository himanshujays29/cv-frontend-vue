import FSMGraph, { FSMGraphSnapshot } from "../core/FSMGraph";
import type { MooreSynthesisResult } from "../synthesis/mooreSynthesizer";

const DEFAULT_FSM_JSON_FILENAME = "fsm_export.json";
const DEFAULT_TRUTH_TABLE_FILENAME = "fsm_truth_table.csv";
const DEFAULT_BOOLEAN_EXPRESSIONS_FILENAME = "fsm_boolean_expressions.txt";
const DEFAULT_CIRCUIT_FILENAME = "fsm_synthesized_circuit.cv";
const DEFAULT_IMAGE_FILENAME = "fsm_canvas.png";
const DEFAULT_EXPORT_VERSION = "1.0";
const DEFAULT_LINE_ENDING = "\n";

type Awaitable<T> = T | Promise<T>;

export type FSMExportPayload = FSMGraphSnapshot;

export interface FSMExportPayloadOptions {
  metadata?: Record<string, unknown>;
  version?: string;
  preserveSnapshotAlphabet?: boolean;
}

export interface TruthTableCsvOptions {
  delimiter?: string;
  includeOutputColumns?: boolean;
  includeHeaderRow?: boolean;
  lineEnding?: string;
}

export interface BooleanExpressionTextOptions {
  lineEnding?: string;
  includeTransitionSummary?: boolean;
}

export interface CircuitVerseProjectExportOptions {
  fileName?: string;
  projectName?: string;
  projectData?: string | Record<string, unknown>;
  generateProjectData?: () => Awaitable<string | Record<string, unknown>>;
  stringifySpace?: number;
}

export interface FSMCanvasPngExportOptions {
  fileName?: string;
  canvas?: HTMLCanvasElement | null;
  svg?: SVGSVGElement | null;
  dataUrl?: string | null;
  getDataUrl?: (() => Awaitable<string>) | null;
  width?: number;
  height?: number;
  pixelRatio?: number;
  backgroundColor?: string | null;
}

function createTimestamp() {
  return new Date().toISOString();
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

function normalizeFileExtension(fileName: string, extension: string) {
  if (fileName.toLowerCase().endsWith(extension.toLowerCase())) {
    return fileName;
  }

  return `${fileName}${extension}`;
}

function escapeCsvCell(value: string, delimiter: string) {
  if (
    value.includes("\"") ||
    value.includes("\n") ||
    value.includes("\r") ||
    value.includes(delimiter)
  ) {
    return `"${value.replaceAll("\"", "\"\"")}"`;
  }

  return value;
}

function serializeCsvRow(values: Array<string | number | boolean | null | undefined>, delimiter: string) {
  return values
    .map((value) => {
      if (value === null || value === undefined) {
        return "";
      }

      return escapeCsvCell(String(value), delimiter);
    })
    .join(delimiter);
}

function ensureBrowserDownloadSupport() {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    throw new Error("FSM exporter: browser download APIs are not available in this environment.");
  }
}

function downloadBlob(filename: string, blob: Blob) {
  ensureBrowserDownloadSupport();

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(objectUrl);
}

function downloadDataUrl(filename: string, dataUrl: string) {
  ensureBrowserDownloadSupport();

  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function getSvgExportDimensions(
  svgElement: SVGSVGElement,
  options: Pick<FSMCanvasPngExportOptions, "width" | "height">,
) {
  const viewBox = svgElement.viewBox?.baseVal;
  const rect = svgElement.getBoundingClientRect();
  const widthAttribute = Number.parseFloat(svgElement.getAttribute("width") ?? "");
  const heightAttribute = Number.parseFloat(svgElement.getAttribute("height") ?? "");
  const width =
    options.width ??
    (Number.isFinite(viewBox?.width) && (viewBox?.width ?? 0) > 0 ? viewBox!.width : undefined) ??
    (Number.isFinite(widthAttribute) && widthAttribute > 0 ? widthAttribute : undefined) ??
    (rect.width > 0 ? rect.width : undefined) ??
    1024;
  const height =
    options.height ??
    (Number.isFinite(viewBox?.height) && (viewBox?.height ?? 0) > 0 ? viewBox!.height : undefined) ??
    (Number.isFinite(heightAttribute) && heightAttribute > 0 ? heightAttribute : undefined) ??
    (rect.height > 0 ? rect.height : undefined) ??
    768;

  return { width, height };
}

async function rasterizeSvgToPngDataUrl(
  svgElement: SVGSVGElement,
  options: FSMCanvasPngExportOptions,
) {
  if (
    typeof document === "undefined" ||
    typeof XMLSerializer === "undefined" ||
    typeof Blob === "undefined" ||
    typeof Image === "undefined"
  ) {
    throw new Error("FSM exporter: SVG to PNG export requires a browser environment.");
  }

  const serializer = new XMLSerializer();
  const svgMarkup = serializer.serializeToString(svgElement);
  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(svgBlob);
  const image = new Image();
  const { width, height } = getSvgExportDimensions(svgElement, options);
  const pixelRatio = options.pixelRatio ?? window.devicePixelRatio ?? 1;

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error("FSM exporter: unable to rasterize the SVG canvas for PNG export."));
      image.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * pixelRatio));
    canvas.height = Math.max(1, Math.round(height * pixelRatio));
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("FSM exporter: could not create a 2D canvas context for PNG export.");
    }

    context.scale(pixelRatio, pixelRatio);

    if (options.backgroundColor) {
      context.fillStyle = options.backgroundColor;
      context.fillRect(0, 0, width, height);
    }

    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function sanitizeExportFilename(fileName: string, fallback = "fsm_export") {
  const trimmed = fileName.trim();

  if (!trimmed) {
    return fallback;
  }

  const segments = trimmed.split(".");
  const extension = segments.length > 1 ? `.${segments.pop()}` : "";
  const basename = segments.join(".") || trimmed;
  const sanitizedBase = basename.replace(/[^a-z0-9._-]+/giu, "_").replace(/^_+|_+$/gu, "");
  const normalizedBase = sanitizedBase.length > 0 ? sanitizedBase : fallback;

  return `${normalizedBase}${extension}`;
}

export function createFSMExportPayload(
  graph: FSMGraph | FSMGraphSnapshot,
  options: FSMExportPayloadOptions = {},
): FSMExportPayload {
  const snapshot = graph instanceof FSMGraph ? graph.toSnapshot() : graph;
  const inferredAlphabet = sanitizeAlphabet(snapshot.transitions.map((transition) => transition.input));
  const alphabet =
    options.preserveSnapshotAlphabet && snapshot.alphabet.length > 0
      ? sanitizeAlphabet(snapshot.alphabet)
      : inferredAlphabet;
  const timestamp = createTimestamp();

  return {
    type: snapshot.type,
    states: snapshot.states.map((state) => ({
      ...state,
      metadata: { ...state.metadata },
    })),
    transitions: snapshot.transitions.map((transition) => ({
      ...transition,
      metadata: { ...transition.metadata },
    })),
    alphabet,
    metadata: {
      ...snapshot.metadata,
      ...(options.metadata ?? {}),
      createdAt: snapshot.metadata.createdAt ?? timestamp,
      updatedAt: timestamp,
      version: options.version ?? snapshot.metadata.version ?? DEFAULT_EXPORT_VERSION,
    },
  };
}

export function serializeFSMJsonExport(
  graph: FSMGraph | FSMGraphSnapshot,
  options: FSMExportPayloadOptions & { space?: number } = {},
) {
  const payload = createFSMExportPayload(graph, options);
  return JSON.stringify(payload, null, options.space ?? 2);
}

export function downloadFSMJsonExport(
  graph: FSMGraph | FSMGraphSnapshot,
  options: FSMExportPayloadOptions & { fileName?: string; space?: number } = {},
) {
  const fileName = normalizeFileExtension(
    sanitizeExportFilename(options.fileName ?? DEFAULT_FSM_JSON_FILENAME, "fsm_export"),
    ".json",
  );
  const json = serializeFSMJsonExport(graph, options);
  downloadBlob(fileName, new Blob([json], { type: "application/json;charset=utf-8" }));
  return json;
}

export function createTruthTableCsv(
  result: MooreSynthesisResult,
  options: TruthTableCsvOptions = {},
) {
  const delimiter = options.delimiter ?? ",";
  const lineEnding = options.lineEnding ?? DEFAULT_LINE_ENDING;
  const rows: string[] = [];
  const header = [
    "Row",
    "Current State",
    "Current State Code",
    ...result.signals.state,
    "Input Symbol",
    ...result.signals.input,
    "Next State",
    "Next State Code",
    ...result.signals.nextState,
  ];

  if (options.includeOutputColumns) {
    header.push("Output", ...result.signals.output);
  }

  if (options.includeHeaderRow !== false) {
    rows.push(serializeCsvRow(header, delimiter));
  }

  for (const row of result.transitionTable) {
    const outputRow = result.outputTable.find((candidate) => candidate.stateId === row.fromStateId);
    const values: Array<string | number | boolean | null | undefined> = [
      row.rowIndex,
      row.fromStateName,
      row.fromStateCode,
      ...row.fromStateBits,
      row.inputSymbol,
      ...row.inputBits,
      row.toStateName,
      row.toStateCode,
      ...row.toStateBits,
    ];

    if (options.includeOutputColumns) {
      values.push(outputRow?.output ?? "", ...(outputRow?.outputBits ?? []));
    }

    rows.push(serializeCsvRow(values, delimiter));
  }

  return rows.join(lineEnding);
}

export function downloadTruthTableCsv(
  result: MooreSynthesisResult,
  options: TruthTableCsvOptions & { fileName?: string } = {},
) {
  const fileName = normalizeFileExtension(
    sanitizeExportFilename(options.fileName ?? DEFAULT_TRUTH_TABLE_FILENAME, "fsm_truth_table"),
    ".csv",
  );
  const csv = createTruthTableCsv(result, options);
  downloadBlob(fileName, new Blob([csv], { type: "text/csv;charset=utf-8" }));
  return csv;
}

export function createBooleanExpressionsText(
  result: MooreSynthesisResult,
  options: BooleanExpressionTextOptions = {},
) {
  const lineEnding = options.lineEnding ?? DEFAULT_LINE_ENDING;
  const sections: string[] = [];

  sections.push("FSM Boolean Expressions");
  sections.push(`Machine Type: ${result.graph.type}`);
  sections.push(`State Bits: ${result.stateBitCount}`);
  sections.push(`Input Bits: ${result.inputBitCount}`);
  sections.push(`Output Bits: ${result.outputBitCount}`);
  sections.push(`Alphabet: ${result.alphabet.join(", ")}`);

  if (options.includeTransitionSummary !== false) {
    sections.push(`Transition Rows: ${result.transitionTable.length}`);
    sections.push(`Output Rows: ${result.outputTable.length}`);
  }

  sections.push("");
  sections.push("Next-State Logic");
  sections.push(...result.booleanExpressions.nextState);
  sections.push("");
  sections.push("Output Logic");
  sections.push(...result.booleanExpressions.output);
  sections.push("");
  sections.push("D-Input Logic");
  sections.push(...result.booleanExpressions.dInput);

  return sections.join(lineEnding);
}

export function downloadBooleanExpressionsText(
  result: MooreSynthesisResult,
  options: BooleanExpressionTextOptions & { fileName?: string } = {},
) {
  const fileName = normalizeFileExtension(
    sanitizeExportFilename(
      options.fileName ?? DEFAULT_BOOLEAN_EXPRESSIONS_FILENAME,
      "fsm_boolean_expressions",
    ),
    ".txt",
  );
  const text = createBooleanExpressionsText(result, options);
  downloadBlob(fileName, new Blob([text], { type: "text/plain;charset=utf-8" }));
  return text;
}

export async function resolveCircuitVerseProjectExportText(
  options: CircuitVerseProjectExportOptions,
) {
  const projectData =
    options.projectData ?? (options.generateProjectData ? await options.generateProjectData() : null);

  if (projectData === null || projectData === undefined) {
    throw new Error(
      "FSM exporter: projectData or generateProjectData is required to export a CircuitVerse .cv file.",
    );
  }

  if (typeof projectData === "string") {
    return projectData;
  }

  return JSON.stringify(projectData, null, options.stringifySpace ?? 2);
}

export async function downloadCircuitVerseProjectExport(
  options: CircuitVerseProjectExportOptions,
) {
  const text = await resolveCircuitVerseProjectExportText(options);
  const baseName = options.fileName ?? options.projectName ?? DEFAULT_CIRCUIT_FILENAME;
  const fileName = normalizeFileExtension(
    sanitizeExportFilename(baseName, "fsm_synthesized_circuit"),
    ".cv",
  );
  downloadBlob(fileName, new Blob([text], { type: "application/json;charset=utf-8" }));
  return text;
}

export async function resolveFSMCanvasPngDataUrl(options: FSMCanvasPngExportOptions) {
  if (options.dataUrl) {
    return options.dataUrl;
  }

  if (options.getDataUrl) {
    const dataUrl = await options.getDataUrl();

    if (!dataUrl) {
      throw new Error("FSM exporter: getDataUrl() did not return a PNG data URL.");
    }

    return dataUrl;
  }

  if (options.canvas) {
    return options.canvas.toDataURL("image/png");
  }

  if (options.svg) {
    return rasterizeSvgToPngDataUrl(options.svg, options);
  }

  throw new Error(
    "FSM exporter: provide canvas, svg, dataUrl, or getDataUrl to export the FSM canvas as PNG.",
  );
}

export async function downloadFSMCanvasPng(options: FSMCanvasPngExportOptions) {
  const fileName = normalizeFileExtension(
    sanitizeExportFilename(options.fileName ?? DEFAULT_IMAGE_FILENAME, "fsm_canvas"),
    ".png",
  );
  const dataUrl = await resolveFSMCanvasPngDataUrl(options);
  downloadDataUrl(fileName, dataUrl);
  return dataUrl;
}

const fsmExporter = {
  sanitizeExportFilename,
  createFSMExportPayload,
  serializeFSMJsonExport,
  downloadFSMJsonExport,
  createTruthTableCsv,
  downloadTruthTableCsv,
  createBooleanExpressionsText,
  downloadBooleanExpressionsText,
  resolveCircuitVerseProjectExportText,
  downloadCircuitVerseProjectExport,
  resolveFSMCanvasPngDataUrl,
  downloadFSMCanvasPng,
};

export default fsmExporter;
