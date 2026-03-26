export { default as FSMState } from "./core/FSMState";
export type { FSMStateOptions, FSMStatePatch, FSMStateSnapshot } from "./core/FSMState";

export { default as FSMTransition } from "./core/FSMTransition";
export type {
  FSMTransitionOptions,
  FSMTransitionPatch,
  FSMTransitionSnapshot,
} from "./core/FSMTransition";

export { default as FSMGraph, FSM_MACHINE_TYPES } from "./core/FSMGraph";
export type {
  FSMGraphMetadata,
  FSMGraphOptions,
  FSMGraphSnapshot,
  FSMMachineType,
  FSMMissingTransitionCoverage,
  FSMTransitionConflict,
} from "./core/FSMGraph";

export { default as FSMHistory } from "./core/FSMHistory";
export type {
  FSMHistoryCommitOptions,
  FSMHistoryEntry,
  FSMHistoryEntrySummary,
  FSMHistoryOptions,
  FSMHistoryResetOptions,
  FSMHistoryTransaction,
} from "./core/FSMHistory";

export { default as FSMCanvas } from "./components/FSMCanvas.vue";
export { default as FSMEditor } from "./components/FSMEditor.vue";
export { default as FSMToolbar } from "./components/FSMToolbar.vue";
export { default as FSMSidePanel } from "./components/FSMSidePanel.vue";
export { default as FSMValidationBar } from "./components/FSMValidationBar.vue";

export { FSM_EDITOR_OPEN_EVENT } from "./events";

export {
  default as minimizeBooleanFunction,
  formatBooleanExpression,
  formatImplicant,
} from "./synthesis/quine-mccluskey";
export type {
  BooleanExpressionFormatOptions,
  QmcImplicant,
  QmcMinimizationOptions,
  QmcMinimizationResult,
} from "./synthesis/quine-mccluskey";

export {
  default as encodeStates,
  getRequiredStateBits,
  integerToBinaryCode,
} from "./synthesis/stateEncoder";
export type {
  EncodedState,
  StateEncodingOptions,
  StateEncodingResult,
} from "./synthesis/stateEncoder";

export { default as AbstractSynthesizer } from "./synthesis/AbstractSynthesizer";
export type {
  SynthesisIssue,
  SynthesisIssueSeverity,
  SynthesisMetadata,
  SynthesisValidationResult,
} from "./synthesis/AbstractSynthesizer";

export {
  default as MooreSynthesizer,
  MooreSynthesisValidationError,
  synthesizeMooreMachine,
  validateMooreMachine,
} from "./synthesis/mooreSynthesizer";
export type {
  MooreBooleanFunction,
  MooreOutputTableRow,
  MooreStateEncodingRow,
  MooreSynthesisResult,
  MooreSynthesizerOptions,
  MooreSynthesisValidationResult,
  MooreTransitionTableRow,
} from "./synthesis/mooreSynthesizer";

export { default as buildCircuitFromMooreSynthesis } from "./synthesis/circuitBuilder";
export type {
  CircuitBuildArtifacts,
  CircuitBuilderCounts,
  CircuitBuilderLayout,
  CircuitBuilderOptions,
} from "./synthesis/circuitBuilder";

export { default as fsmExporter } from "./io/fsmExporter";
export {
  createBooleanExpressionsText,
  createFSMExportPayload,
  createTruthTableCsv,
  downloadBooleanExpressionsText,
  downloadCircuitVerseProjectExport,
  downloadFSMCanvasPng,
  downloadFSMJsonExport,
  downloadTruthTableCsv,
  resolveCircuitVerseProjectExportText,
  resolveFSMCanvasPngDataUrl,
  sanitizeExportFilename,
  serializeFSMJsonExport,
} from "./io/fsmExporter";
export type {
  BooleanExpressionTextOptions,
  CircuitVerseProjectExportOptions,
  FSMCanvasPngExportOptions,
  FSMExportPayload,
  FSMExportPayloadOptions,
  TruthTableCsvOptions,
} from "./io/fsmExporter";

export { default as fsmImporter } from "./io/fsmImporter";
export {
  extractFSMFromCircuitVerseProject,
  importFSMFromFile,
  importFSMFromJSON,
  parseFSMJson,
  readTextFromFile,
  validateFSMJsonPayload,
  FSMImporterError,
} from "./io/fsmImporter";
export type {
  CircuitVerseProjectImportResult,
  FSMImportIssue,
  FSMImportIssueSeverity,
  FSMImportOptions,
  FSMImportValidationResult,
} from "./io/fsmImporter";

export { default as projectIntegration, FSMProjectAutosave } from "./io/projectIntegration";
export {
  DEFAULT_AUTOSAVE_INTERVAL_MS,
  DEFAULT_MAX_LOCAL_DRAFTS,
  DEFAULT_REMOTE_ENDPOINT_TEMPLATE,
  FSM_LOCAL_DRAFT_INDEX_KEY,
  FSM_LOCAL_DRAFT_PREFIX,
  deleteLocalFSMDraft,
  findLatestDraftForProject,
  listLocalFSMDrafts,
  loadFSMForProject,
  loadLocalFSMDraft,
  saveFSMDraftLocally,
  saveFSMToProject,
} from "./io/projectIntegration";
export type {
  FSMAutosaveStatus,
  FSMLocalDraftEnvelope,
  FSMLocalDraftRecord,
  FSMProjectAutosaveOptions,
  FSMProjectContext,
  LoadFSMForProjectOptions,
  LoadFSMResult,
  SaveFSMResult,
  SaveFSMToProjectOptions,
} from "./io/projectIntegration";
