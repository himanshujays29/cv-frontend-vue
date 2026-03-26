import FSMGraph, { FSMGraphSnapshot } from "../core/FSMGraph";
import { createFSMExportPayload, FSMExportPayload } from "./fsmExporter";
import { importFSMFromJSON, parseFSMJson } from "./fsmImporter";

export const FSM_LOCAL_DRAFT_PREFIX = "cv_fsm_draft_";
export const FSM_LOCAL_DRAFT_INDEX_KEY = "cv_fsm_drafts";
export const DEFAULT_AUTOSAVE_INTERVAL_MS = 60_000;
export const DEFAULT_MAX_LOCAL_DRAFTS = 5;
export const DEFAULT_REMOTE_ENDPOINT_TEMPLATE = "/api/v1/projects/:id/fsm";

type Awaitable<T> = T | Promise<T>;

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Pick<Response, "ok" | "status" | "json" | "text">>;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function createTimestamp() {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeProjectId(value: string | number | null | undefined) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

function getCookie(name: string) {
  if (typeof document === "undefined") {
    return null;
  }

  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? match[2] : null;
}

function getCsrfToken() {
  if (typeof document === "undefined") {
    return null;
  }

  return document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") ?? null;
}

function getDefaultFetch() {
  if (typeof fetch !== "function") {
    return null;
  }

  return fetch.bind(globalThis) as FetchLike;
}

function getDefaultLocalStorage() {
  if (typeof localStorage === "undefined") {
    return null;
  }

  return localStorage as StorageLike;
}

function getDefaultWindowContext() {
  if (typeof window === "undefined") {
    return {};
  }

  const browserWindow = window as Window & typeof globalThis & {
    isUserLoggedIn?: boolean;
    logixProjectId?: string | number | null;
    projectId?: string | number | null;
  };

  return {
    isLoggedIn: browserWindow.isUserLoggedIn,
    projectId: browserWindow.logixProjectId ?? browserWindow.projectId ?? null,
  };
}

function createDraftKey(seed = Date.now()) {
  return `${FSM_LOCAL_DRAFT_PREFIX}${seed}`;
}

function isFSMDraftKey(value: string) {
  return value.startsWith(FSM_LOCAL_DRAFT_PREFIX);
}

function parseStoredJson<T>(value: string | null, fallback: T) {
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function resolvePayload(source: FSMGraph | FSMGraphSnapshot | FSMExportPayload) {
  return createFSMExportPayload(source);
}

function trimDrafts(
  drafts: FSMLocalDraftRecord[],
  maxDrafts: number,
  storage: StorageLike | null,
) {
  if (!storage || drafts.length <= maxDrafts) {
    return drafts;
  }

  const retainedDrafts = drafts
    .slice()
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, maxDrafts);
  const retainedKeys = new Set(retainedDrafts.map((draft) => draft.key));

  for (const draft of drafts) {
    if (!retainedKeys.has(draft.key)) {
      storage.removeItem(draft.key);
    }
  }

  return retainedDrafts;
}

export interface FSMProjectContext {
  isLoggedIn?: boolean;
  projectId?: string | number | null;
  projectName?: string | null;
  authToken?: string | null;
  csrfToken?: string | null;
  apiBaseUrl?: string;
  remoteEndpointTemplate?: string;
  fetchImpl?: FetchLike | null;
  localStorageImpl?: StorageLike | null;
}

export interface FSMLocalDraftRecord {
  key: string;
  title: string;
  machineType: FSMExportPayload["type"];
  graphId?: string;
  projectId?: string | null;
  projectName?: string | null;
  stateCount: number;
  transitionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FSMLocalDraftEnvelope {
  record: FSMLocalDraftRecord;
  payload: FSMExportPayload;
}

export interface SaveFSMToProjectOptions extends FSMProjectContext {
  draftKey?: string;
  fallbackToLocalDraftOnFailure?: boolean;
  maxLocalDrafts?: number;
}

export interface SaveFSMResult {
  storage: "remote" | "local";
  savedAt: string;
  payload: FSMExportPayload;
  draftKey?: string;
  responseStatus?: number;
  endpoint?: string;
  warning?: string;
}

export interface LoadFSMForProjectOptions extends FSMProjectContext {
  projectData?: unknown;
}

export interface LoadFSMResult {
  source: "project" | "local-draft" | "none";
  graph: FSMGraph | null;
  payload: FSMExportPayload | null;
  draft?: FSMLocalDraftEnvelope | null;
  warning?: string;
}

export interface FSMAutosaveStatus {
  active: boolean;
  dirty: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  storage: "remote" | "local" | null;
  draftKey: string | null;
  error: Error | null;
}

export interface FSMProjectAutosaveOptions extends SaveFSMToProjectOptions {
  intervalMs?: number;
  getSource: () => FSMGraph | FSMGraphSnapshot | FSMExportPayload | null;
  onStatusChange?: (status: FSMAutosaveStatus) => void;
}

function resolveProjectContext(overrides: FSMProjectContext = {}) {
  const windowContext = getDefaultWindowContext();

  return {
    isLoggedIn: overrides.isLoggedIn ?? Boolean(windowContext.isLoggedIn),
    projectId: normalizeProjectId(overrides.projectId ?? windowContext.projectId),
    projectName: overrides.projectName ?? null,
    authToken: overrides.authToken ?? getCookie("cvt"),
    csrfToken: overrides.csrfToken ?? getCsrfToken(),
    apiBaseUrl: overrides.apiBaseUrl ?? "",
    remoteEndpointTemplate: overrides.remoteEndpointTemplate ?? DEFAULT_REMOTE_ENDPOINT_TEMPLATE,
    fetchImpl: overrides.fetchImpl ?? getDefaultFetch(),
    localStorageImpl: overrides.localStorageImpl ?? getDefaultLocalStorage(),
  };
}

function buildRemoteEndpoint(
  projectId: string,
  apiBaseUrl: string,
  template: string,
) {
  const normalizedBase = apiBaseUrl.replace(/\/+$/u, "");
  const path = template.replace(":id", encodeURIComponent(projectId));
  return normalizedBase ? `${normalizedBase}${path}` : path;
}

function buildDraftRecord(
  payload: FSMExportPayload,
  options: {
    key: string;
    projectId?: string | null;
    projectName?: string | null;
    previousRecord?: FSMLocalDraftRecord | null;
  },
): FSMLocalDraftRecord {
  const previousRecord = options.previousRecord ?? null;
  const title =
    options.projectName ??
    previousRecord?.projectName ??
    payload.metadata.graphId ??
    payload.states.find((state) => state.isInitial)?.name ??
    "FSM Draft";
  const timestamp = createTimestamp();

  return {
    key: options.key,
    title,
    machineType: payload.type,
    graphId: payload.metadata.graphId,
    projectId: options.projectId ?? previousRecord?.projectId ?? null,
    projectName: options.projectName ?? previousRecord?.projectName ?? null,
    stateCount: payload.states.length,
    transitionCount: payload.transitions.length,
    createdAt: previousRecord?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

function readDraftIndex(storage: StorageLike | null) {
  if (!storage) {
    return [] as FSMLocalDraftRecord[];
  }

  return parseStoredJson<FSMLocalDraftRecord[]>(storage.getItem(FSM_LOCAL_DRAFT_INDEX_KEY), []);
}

function writeDraftIndex(storage: StorageLike | null, drafts: FSMLocalDraftRecord[]) {
  if (!storage) {
    return;
  }

  storage.setItem(FSM_LOCAL_DRAFT_INDEX_KEY, JSON.stringify(drafts));
}

function readDraftEnvelope(storage: StorageLike | null, key: string) {
  if (!storage) {
    return null;
  }

  return parseStoredJson<FSMLocalDraftEnvelope | null>(storage.getItem(key), null);
}

function normalizeProjectPayloadCandidate(candidate: unknown) {
  if (!candidate) {
    return null;
  }

  if (typeof candidate === "string") {
    try {
      return parseFSMJson(candidate);
    } catch {
      return null;
    }
  }

  if (isRecord(candidate)) {
    try {
      return parseFSMJson(candidate);
    } catch {
      return null;
    }
  }

  return null;
}

function extractFSMMetadataFromProject(projectData: unknown) {
  if (!isRecord(projectData)) {
    return null;
  }

  const candidates: unknown[] = [
    projectData.fsmData,
    projectData.fsm_data,
    isRecord(projectData.metadata) ? projectData.metadata.fsmData : null,
    isRecord(projectData.metadata) ? projectData.metadata.fsm_data : null,
  ];

  for (const candidate of candidates) {
    const payload = normalizeProjectPayloadCandidate(candidate);

    if (payload) {
      return payload;
    }
  }

  return null;
}

export function listLocalFSMDrafts(
  options: Pick<FSMProjectContext, "localStorageImpl"> & { limit?: number } = {},
) {
  const storage = resolveProjectContext(options).localStorageImpl;
  const limit = options.limit ?? DEFAULT_MAX_LOCAL_DRAFTS;

  return readDraftIndex(storage)
    .filter((draft) => isFSMDraftKey(draft.key))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, limit);
}

export function saveFSMDraftLocally(
  source: FSMGraph | FSMGraphSnapshot | FSMExportPayload,
  options: Pick<
    SaveFSMToProjectOptions,
    "draftKey" | "localStorageImpl" | "maxLocalDrafts" | "projectId" | "projectName"
  > = {},
) {
  const context = resolveProjectContext(options);
  const storage = context.localStorageImpl;

  if (!storage) {
    throw new Error("FSM project integration: localStorage is not available.");
  }

  const payload = resolvePayload(source);
  const draftKey = options.draftKey ?? createDraftKey();
  const previousEnvelope = readDraftEnvelope(storage, draftKey);
  const record = buildDraftRecord(payload, {
    key: draftKey,
    projectId: context.projectId,
    projectName: context.projectName,
    previousRecord: previousEnvelope?.record ?? null,
  });
  const envelope: FSMLocalDraftEnvelope = {
    record,
    payload,
  };

  storage.setItem(draftKey, JSON.stringify(envelope));

  const existingDrafts = readDraftIndex(storage).filter((draft) => draft.key !== draftKey);
  const nextDrafts = trimDrafts(
    [record, ...existingDrafts],
    options.maxLocalDrafts ?? DEFAULT_MAX_LOCAL_DRAFTS,
    storage,
  );

  writeDraftIndex(storage, nextDrafts);

  return envelope;
}

export function loadLocalFSMDraft(
  draftKey: string,
  options: Pick<FSMProjectContext, "localStorageImpl"> = {},
) {
  const storage = resolveProjectContext(options).localStorageImpl;
  const envelope = readDraftEnvelope(storage, draftKey);

  if (!envelope) {
    return null;
  }

  return {
    ...envelope,
    graph: importFSMFromJSON(envelope.payload),
  };
}

export function deleteLocalFSMDraft(
  draftKey: string,
  options: Pick<FSMProjectContext, "localStorageImpl"> = {},
) {
  const storage = resolveProjectContext(options).localStorageImpl;

  if (!storage) {
    return false;
  }

  const drafts = readDraftIndex(storage).filter((draft) => draft.key !== draftKey);
  storage.removeItem(draftKey);
  writeDraftIndex(storage, drafts);
  return true;
}

export function findLatestDraftForProject(
  projectId: string | number | null | undefined,
  options: Pick<FSMProjectContext, "localStorageImpl"> = {},
) {
  const normalizedProjectId = normalizeProjectId(projectId);

  if (!normalizedProjectId) {
    return null;
  }

  return listLocalFSMDrafts(options).find((draft) => draft.projectId === normalizedProjectId) ?? null;
}

export async function saveFSMToProject(
  source: FSMGraph | FSMGraphSnapshot | FSMExportPayload,
  options: SaveFSMToProjectOptions = {},
): Promise<SaveFSMResult> {
  const context = resolveProjectContext(options);
  const payload = resolvePayload(source);
  const savedAt = createTimestamp();

  if (context.isLoggedIn && context.projectId && context.fetchImpl) {
    const endpoint = buildRemoteEndpoint(
      context.projectId,
      context.apiBaseUrl,
      context.remoteEndpointTemplate,
    );
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    if (context.authToken) {
      headers.Authorization = `Token ${context.authToken}`;
    }

    if (context.csrfToken) {
      headers["X-CSRF-Token"] = context.csrfToken;
    }

    const response = await context.fetchImpl(endpoint, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ fsm_data: payload }),
    });

    if (response.ok) {
      return {
        storage: "remote",
        savedAt,
        payload,
        responseStatus: response.status,
        endpoint,
      };
    }

    if (options.fallbackToLocalDraftOnFailure === false) {
      throw new Error(
        `FSM project integration: remote save failed with HTTP ${response.status}.`,
      );
    }

    const localDraft = saveFSMDraftLocally(payload, {
      draftKey: options.draftKey,
      localStorageImpl: context.localStorageImpl,
      maxLocalDrafts: options.maxLocalDrafts,
      projectId: context.projectId,
      projectName: context.projectName,
    });

    return {
      storage: "local",
      savedAt: localDraft.record.updatedAt,
      payload: localDraft.payload,
      draftKey: localDraft.record.key,
      responseStatus: response.status,
      endpoint,
      warning: `Remote save failed with HTTP ${response.status}; saved as a local FSM draft instead.`,
    };
  }

  const localDraft = saveFSMDraftLocally(payload, {
    draftKey: options.draftKey,
    localStorageImpl: context.localStorageImpl,
    maxLocalDrafts: options.maxLocalDrafts,
    projectId: context.projectId,
    projectName: context.projectName,
  });

  return {
    storage: "local",
    savedAt: localDraft.record.updatedAt,
    payload: localDraft.payload,
    draftKey: localDraft.record.key,
  };
}

export function loadFSMForProject(options: LoadFSMForProjectOptions = {}): LoadFSMResult {
  const context = resolveProjectContext(options);
  const projectPayload = extractFSMMetadataFromProject(options.projectData);

  if (projectPayload) {
    return {
      source: "project",
      graph: importFSMFromJSON(projectPayload),
      payload: projectPayload,
      draft: null,
    };
  }

  const latestDraft = findLatestDraftForProject(context.projectId, {
    localStorageImpl: context.localStorageImpl,
  });

  if (latestDraft) {
    const loadedDraft = loadLocalFSMDraft(latestDraft.key, {
      localStorageImpl: context.localStorageImpl,
    });

    if (loadedDraft) {
      return {
        source: "local-draft",
        graph: loadedDraft.graph,
        payload: loadedDraft.payload,
        draft: {
          record: loadedDraft.record,
          payload: loadedDraft.payload,
        },
        warning: "Loaded the most recent local FSM draft for this project.",
      };
    }
  }

  return {
    source: "none",
    graph: null,
    payload: null,
    draft: null,
  };
}

export class FSMProjectAutosave {
  private readonly options: FSMProjectAutosaveOptions;

  private readonly intervalMs: number;

  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  private inFlightSave: Promise<SaveFSMResult | null> | null = null;

  private pendingDirty = false;

  private status: FSMAutosaveStatus;

  constructor(options: FSMProjectAutosaveOptions) {
    this.options = options;
    this.intervalMs = options.intervalMs ?? DEFAULT_AUTOSAVE_INTERVAL_MS;
    this.status = {
      active: false,
      dirty: false,
      saving: false,
      lastSavedAt: null,
      storage: null,
      draftKey: options.draftKey ?? null,
      error: null,
    };
  }

  getStatus() {
    return { ...this.status };
  }

  start() {
    if (this.intervalHandle) {
      return this.getStatus();
    }

    this.intervalHandle = setInterval(() => {
      void this.flush();
    }, this.intervalMs);
    this.updateStatus({ active: true });
    return this.getStatus();
  }

  stop() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }

    this.updateStatus({ active: false, saving: false });
    return this.getStatus();
  }

  markDirty(isDirty = true) {
    if (this.status.saving && isDirty) {
      this.pendingDirty = true;
    }

    this.updateStatus({ dirty: isDirty || this.pendingDirty });
    return this.getStatus();
  }

  async flush(force = false) {
    if (this.inFlightSave) {
      return this.inFlightSave;
    }

    if (!force && !this.status.dirty) {
      return null;
    }

    const source = this.options.getSource();

    if (!source) {
      return null;
    }

    this.updateStatus({ saving: true, error: null });
    const draftKey = this.status.draftKey ?? this.options.draftKey ?? createDraftKey();
    this.status.draftKey = draftKey;
    this.pendingDirty = false;

    this.inFlightSave = saveFSMToProject(source, {
      ...this.options,
      draftKey,
    })
      .then((result) => {
        this.updateStatus({
          dirty: this.pendingDirty,
          saving: false,
          storage: result.storage,
          lastSavedAt: result.savedAt,
          draftKey: result.draftKey ?? draftKey,
          error: null,
        });
        return result;
      })
      .catch((error) => {
        const normalizedError = error instanceof Error ? error : new Error(String(error));
        this.updateStatus({
          dirty: true,
          saving: false,
          error: normalizedError,
          draftKey,
        });
        throw normalizedError;
      })
      .finally(() => {
        this.inFlightSave = null;

        if (this.pendingDirty && this.status.active) {
          this.pendingDirty = false;
          void this.flush();
        }
      });

    return this.inFlightSave;
  }

  private updateStatus(patch: Partial<FSMAutosaveStatus>) {
    this.status = {
      ...this.status,
      ...patch,
    };
    this.options.onStatusChange?.(this.getStatus());
  }
}

const projectIntegration = {
  FSM_LOCAL_DRAFT_PREFIX,
  FSM_LOCAL_DRAFT_INDEX_KEY,
  DEFAULT_AUTOSAVE_INTERVAL_MS,
  DEFAULT_MAX_LOCAL_DRAFTS,
  DEFAULT_REMOTE_ENDPOINT_TEMPLATE,
  listLocalFSMDrafts,
  saveFSMDraftLocally,
  loadLocalFSMDraft,
  deleteLocalFSMDraft,
  findLatestDraftForProject,
  saveFSMToProject,
  loadFSMForProject,
  FSMProjectAutosave,
};

export default projectIntegration;
