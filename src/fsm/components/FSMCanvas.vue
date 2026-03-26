<template>
  <div
    ref="containerRef"
    class="fsm-canvas"
    :class="{
      'fsm-canvas--readonly': readonly,
      'fsm-canvas--space-pan': spacePressed,
    }"
    tabindex="0"
    role="application"
    aria-label="Finite state machine drawing canvas"
    @focusin="canvasHasFocus = true"
    @focusout="handleFocusOut"
    @contextmenu.prevent
  >
    <svg
      ref="svgRef"
      class="fsm-canvas__surface"
      :viewBox="`0 0 ${viewport.width} ${viewport.height}`"
      aria-label="FSM editor surface"
      @wheel.prevent="handleWheel"
    >
      <defs>
        <pattern
          :id="minorGridPatternId"
          patternUnits="userSpaceOnUse"
          :x="minorGridOffset.x"
          :y="minorGridOffset.y"
          :width="scaledGridSize"
          :height="scaledGridSize"
        >
          <path
            :d="`M ${scaledGridSize} 0 L 0 0 0 ${scaledGridSize}`"
            class="fsm-canvas__grid-line"
          />
        </pattern>
        <pattern
          :id="majorGridPatternId"
          patternUnits="userSpaceOnUse"
          :x="majorGridOffset.x"
          :y="majorGridOffset.y"
          :width="scaledMajorGridSize"
          :height="scaledMajorGridSize"
        >
          <path
            :d="`M ${scaledMajorGridSize} 0 L 0 0 0 ${scaledMajorGridSize}`"
            class="fsm-canvas__grid-line fsm-canvas__grid-line--major"
          />
        </pattern>

        <marker
          :id="arrowMarkerId"
          markerWidth="12"
          markerHeight="12"
          refX="10"
          refY="6"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 12 6 L 0 12 z" class="fsm-canvas__arrow" />
        </marker>
        <marker
          :id="arrowMarkerSelectedId"
          markerWidth="12"
          markerHeight="12"
          refX="10"
          refY="6"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 12 6 L 0 12 z" class="fsm-canvas__arrow fsm-canvas__arrow--selected" />
        </marker>
        <marker
          :id="arrowMarkerDraftId"
          markerWidth="12"
          markerHeight="12"
          refX="10"
          refY="6"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 12 6 L 0 12 z" class="fsm-canvas__arrow fsm-canvas__arrow--draft" />
        </marker>
      </defs>

      <rect
        class="fsm-canvas__backdrop"
        x="0"
        y="0"
        :width="viewport.width"
        :height="viewport.height"
        @pointerdown="handleBackgroundPointerDown"
        @dblclick.stop="handleBackgroundDoubleClick"
        @contextmenu.prevent.stop="handleCanvasContextMenu"
      />
      <rect
        v-if="gridVisible"
        class="fsm-canvas__grid fsm-canvas__grid--minor"
        x="0"
        y="0"
        :width="viewport.width"
        :height="viewport.height"
        :fill="`url(#${minorGridPatternId})`"
        pointer-events="none"
      />
      <rect
        v-if="gridVisible"
        class="fsm-canvas__grid fsm-canvas__grid--major"
        x="0"
        y="0"
        :width="viewport.width"
        :height="viewport.height"
        :fill="`url(#${majorGridPatternId})`"
        pointer-events="none"
      />

      <g class="fsm-canvas__scene" :transform="sceneTransform">
        <g class="fsm-canvas__transition-layer">
          <g
            v-for="geometry in transitionGeometries"
            :key="geometry.transition.id"
            class="fsm-canvas__transition"
            :class="{
              'is-selected': selectedTransitionIds.has(geometry.transition.id),
              'is-hovered': hoveredTransitionId === geometry.transition.id,
            }"
          >
            <path
              class="fsm-canvas__transition-hitbox"
              :d="geometry.path"
              tabindex="0"
              role="button"
              :aria-label="`Transition ${geometry.label}`"
              @pointerenter="hoveredTransitionId = geometry.transition.id"
              @pointerleave="hoveredTransitionId = null"
              @pointerdown.stop="handleTransitionPointerDown(geometry.transition.id, $event)"
              @keydown="handleTransitionKeydown(geometry.transition.id, $event)"
              @contextmenu.prevent.stop="handleTransitionContextMenu(geometry.transition.id, $event)"
            />
            <path
              class="fsm-canvas__transition-path"
              :class="{
                'fsm-canvas__transition-path--selected': selectedTransitionIds.has(geometry.transition.id),
              }"
              :d="geometry.path"
              :marker-end="selectedTransitionIds.has(geometry.transition.id)
                ? `url(#${arrowMarkerSelectedId})`
                : `url(#${arrowMarkerId})`"
              pointer-events="none"
            />

            <g
              class="fsm-canvas__edge-label"
              :transform="`translate(${geometry.labelPoint.x} ${geometry.labelPoint.y})`"
              role="button"
              tabindex="0"
              :aria-label="`Edit transition label for ${geometry.label}`"
              @click.stop="openTransitionEditor(geometry.transition.id)"
              @keydown="handleTransitionLabelKeydown(geometry.transition.id, $event)"
            >
              <rect
                :x="-geometry.labelWidth / 2"
                :y="-14"
                :width="geometry.labelWidth"
                height="28"
                rx="10"
                class="fsm-canvas__edge-label-chip"
              />
              <text class="fsm-canvas__edge-label-text" text-anchor="middle" dominant-baseline="middle">
                {{ geometry.label }}
              </text>
            </g>
          </g>
        </g>

        <path
          v-if="draftTransitionGeometry"
          class="fsm-canvas__transition-path fsm-canvas__transition-path--draft"
          :d="draftTransitionGeometry.path"
          :marker-end="`url(#${arrowMarkerDraftId})`"
          pointer-events="none"
        />

        <g class="fsm-canvas__state-layer">
          <g
            v-for="state in stateList"
            :key="state.id"
            class="fsm-canvas__state"
            :class="{
              'is-selected': selectedStateIds.has(state.id),
              'is-hovered': hoveredStateId === state.id,
              'is-drop-target': edgeDraftTargetStateId === state.id,
            }"
            :transform="`translate(${state.x} ${state.y})`"
            tabindex="0"
            role="button"
            :aria-label="`State ${state.name}`"
            @pointerenter="hoveredStateId = state.id"
            @pointerleave="hoveredStateId = hoveredStateId === state.id ? null : hoveredStateId"
            @pointerdown.stop="handleStatePointerDown(state.id, $event)"
            @dblclick.stop="openStateEditor(state.id)"
            @keydown="handleStateKeydown(state.id, $event)"
            @contextmenu.prevent.stop="handleStateContextMenu(state.id, $event)"
          >
            <path
              v-if="state.isInitial"
              class="fsm-canvas__initial-arrow"
              :d="getInitialArrowPath(state)"
              :marker-end="`url(#${arrowMarkerId})`"
              pointer-events="none"
            />

            <circle
              class="fsm-canvas__state-body"
              :r="stateRadius"
              vector-effect="non-scaling-stroke"
            />
            <circle
              v-if="state.isFinal"
              class="fsm-canvas__state-body fsm-canvas__state-body--inner"
              :r="stateRadius - 7"
              vector-effect="non-scaling-stroke"
              pointer-events="none"
            />
            <circle
              v-if="selectedStateIds.has(state.id)"
              class="fsm-canvas__state-selection-ring"
              :r="stateRadius + 7"
              vector-effect="non-scaling-stroke"
              pointer-events="none"
            />

            <text class="fsm-canvas__state-name" text-anchor="middle">
              {{ state.name }}
            </text>
            <text class="fsm-canvas__state-output" text-anchor="middle">
              {{ formatStateOutput(state.output) }}
            </text>

            <circle
              v-if="!readonly"
              class="fsm-canvas__edge-handle"
              :cx="stateRadius - 2"
              cy="0"
              r="9"
              role="button"
              tabindex="0"
              aria-label="Create transition from state"
              @pointerdown.stop="handleEdgeHandlePointerDown(state.id, $event)"
              @keydown="handleEdgeHandleKeydown(state.id, $event)"
            />
            <path
              v-if="!readonly"
              class="fsm-canvas__edge-handle-icon"
              :d="getEdgeHandleIconPath(stateRadius - 2, 0)"
              pointer-events="none"
            />
          </g>
        </g>

        <rect
          v-if="marqueeRect"
          class="fsm-canvas__marquee"
          :x="marqueeRect.x"
          :y="marqueeRect.y"
          :width="marqueeRect.width"
          :height="marqueeRect.height"
          pointer-events="none"
        />
      </g>
    </svg>

    <div v-if="stateList.length === 0" class="fsm-canvas__empty">
      <p class="fsm-canvas__empty-title">Double-click anywhere to create your first state</p>
      <p class="fsm-canvas__empty-copy">
        Drag states to move them, use the node handle to create transitions, and use the mouse wheel
        to zoom.
      </p>
    </div>

    <div class="fsm-canvas__hud" aria-label="Canvas controls">
      <button
        type="button"
        class="fsm-canvas__hud-button"
        aria-label="Fit canvas to screen"
        @click="fitToScreen"
      >
        Fit
      </button>
      <button
        type="button"
        class="fsm-canvas__hud-button"
        :class="{ 'is-active': gridVisible }"
        aria-label="Toggle canvas grid"
        @click="toggleGrid"
      >
        Grid
      </button>
      <button
        type="button"
        class="fsm-canvas__hud-button"
        :class="{ 'is-active': snapToGridEnabled }"
        aria-label="Toggle snap to grid"
        @click="toggleSnapToGrid"
      >
        Snap
      </button>
      <div class="fsm-canvas__hud-zoom" aria-live="polite">{{ zoomLabel }}</div>
    </div>

    <form
      v-if="editing && editing.kind === 'state'"
      class="fsm-canvas__editor"
      :style="editorStyle"
      @submit.prevent="saveStateEditor"
      @pointerdown.stop
    >
      <label class="fsm-canvas__editor-field">
        <span class="fsm-canvas__editor-label">State Label</span>
        <input
          ref="stateNameInputRef"
          v-model.trim="editing.name"
          class="fsm-canvas__editor-input"
          aria-label="State label"
          maxlength="32"
        />
      </label>
      <label class="fsm-canvas__editor-field">
        <span class="fsm-canvas__editor-label">Output</span>
        <input
          v-model.trim="editing.output"
          class="fsm-canvas__editor-input"
          aria-label="State output"
          maxlength="32"
          placeholder="0"
        />
      </label>
      <label class="fsm-canvas__editor-check">
        <input v-model="editing.isInitial" type="checkbox" aria-label="Mark state as initial" />
        <span>Initial state</span>
      </label>
      <label class="fsm-canvas__editor-check">
        <input v-model="editing.isFinal" type="checkbox" aria-label="Mark state as final" />
        <span>Final / accepting</span>
      </label>
      <div class="fsm-canvas__editor-actions">
        <button type="button" class="fsm-canvas__editor-button fsm-canvas__editor-button--ghost" @click="closeEditor">
          Cancel
        </button>
        <button type="submit" class="fsm-canvas__editor-button">
          Save
        </button>
      </div>
    </form>

    <form
      v-if="editing && editing.kind === 'transition'"
      class="fsm-canvas__editor"
      :style="editorStyle"
      @submit.prevent="saveTransitionEditor"
      @pointerdown.stop
    >
      <label class="fsm-canvas__editor-field">
        <span class="fsm-canvas__editor-label">Input Label</span>
        <input
          ref="transitionInputRef"
          v-model.trim="editing.input"
          class="fsm-canvas__editor-input"
          aria-label="Transition input label"
          maxlength="64"
          placeholder="0"
        />
      </label>
      <div class="fsm-canvas__editor-actions">
        <button type="button" class="fsm-canvas__editor-button fsm-canvas__editor-button--ghost" @click="closeEditor">
          Cancel
        </button>
        <button type="submit" class="fsm-canvas__editor-button">
          Save
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import FSMGraph, { FSMGraphSnapshot } from "../core/FSMGraph";
import FSMHistory from "../core/FSMHistory";
import FSMState from "../core/FSMState";
import FSMTransition from "../core/FSMTransition";

type Point = {
  x: number;
  y: number;
};

type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type TransitionGroupMeta = {
  directionIndex: number;
  directionCount: number;
  reciprocalExists: boolean;
  reciprocalSign: number;
};

type TransitionGeometry = {
  transition: FSMTransition;
  fromState: FSMState;
  toState: FSMState;
  path: string;
  label: string;
  labelPoint: Point;
  labelWidth: number;
};

type StateEditor = {
  kind: "state";
  stateId: string;
  x: number;
  y: number;
  name: string;
  output: string;
  isInitial: boolean;
  isFinal: boolean;
};

type TransitionEditor = {
  kind: "transition";
  transitionId: string;
  x: number;
  y: number;
  input: string;
};

type EditorState = StateEditor | TransitionEditor;

type PanOperation = {
  type: "pan";
  pointerId: number;
  startLocal: Point;
  startPan: Point;
};

type DragStatesOperation = {
  type: "drag-states";
  pointerId: number;
  startWorld: Point;
  stateIds: string[];
  startPositions: Record<string, Point>;
  moved: boolean;
};

type MarqueeOperation = {
  type: "marquee";
  pointerId: number;
  startWorld: Point;
  currentWorld: Point;
  appendSelection: boolean;
  initialStateSelection: string[];
  initialTransitionSelection: string[];
  moved: boolean;
};

type EdgeOperation = {
  type: "edge";
  pointerId: number;
  sourceStateId: string;
  startWorld: Point;
  currentWorld: Point;
  targetStateId: string | null;
};

type CanvasOperation = PanOperation | DragStatesOperation | MarqueeOperation | EdgeOperation;

type ChangeReason =
  | "refresh"
  | "create-state"
  | "update-state"
  | "delete-selection"
  | "create-transition"
  | "update-transition"
  | "undo"
  | "redo"
  | "drag-state";

type SelectionPayload = {
  stateIds: string[];
  transitionIds: string[];
};

type ViewportPayload = {
  panX: number;
  panY: number;
  zoom: number;
};

type SettingsPayload = {
  gridEnabled: boolean;
  snapToGrid: boolean;
};

type ContextMenuPayload = {
  x: number;
  y: number;
  targetType: "canvas" | "state" | "transition";
  targetId?: string;
};

type GraphChangePayload = {
  reason: ChangeReason;
  snapshot: FSMGraphSnapshot;
  graph: FSMGraph;
};

let componentIdCounter = 0;

function createComponentId() {
  componentIdCounter += 1;
  return `fsm_canvas_${componentIdCounter.toString(36)}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function modulo(value: number, divisor: number) {
  if (divisor === 0) {
    return 0;
  }

  return ((value % divisor) + divisor) % divisor;
}

function distanceBetween(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function lerpPoint(from: Point, to: Point, weight: number): Point {
  return {
    x: from.x + (to.x - from.x) * weight,
    y: from.y + (to.y - from.y) * weight,
  };
}

function cubicBezierPoint(start: Point, control1: Point, control2: Point, end: Point, t: number): Point {
  const inverse = 1 - t;
  const inverse2 = inverse * inverse;
  const inverse3 = inverse2 * inverse;
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x:
      inverse3 * start.x +
      3 * inverse2 * t * control1.x +
      3 * inverse * t2 * control2.x +
      t3 * end.x,
    y:
      inverse3 * start.y +
      3 * inverse2 * t * control1.y +
      3 * inverse * t2 * control2.y +
      t3 * end.y,
  };
}

function normalizeRect(a: Point, b: Point): Rect {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const right = Math.max(a.x, b.x);
  const bottom = Math.max(a.y, b.y);

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

function pointOnCircle(center: Point, radius: number, angleInDegrees: number): Point {
  const radians = (angleInDegrees * Math.PI) / 180;
  return {
    x: center.x + Math.cos(radians) * radius,
    y: center.y + Math.sin(radians) * radius,
  };
}

function buildTransitionGeometry(
  transition: FSMTransition,
  fromState: FSMState,
  toState: FSMState,
  stateRadius: number,
  groupMeta: TransitionGroupMeta,
): TransitionGeometry {
  const label = transition.input?.trim() ? transition.input.trim() : "input";
  const labelWidth = Math.max(56, label.length * 8 + 22);

  if (transition.isSelfLoop) {
    const start = pointOnCircle(fromState.position, stateRadius - 4, -25);
    const end = pointOnCircle(fromState.position, stateRadius - 4, -205);
    const control1 = {
      x: fromState.x + stateRadius * 1.55,
      y: fromState.y - stateRadius * 1.85,
    };
    const control2 = {
      x: fromState.x - stateRadius * 0.2,
      y: fromState.y - stateRadius * 1.9,
    };
    const labelPoint = {
      x: fromState.x + stateRadius * 0.95,
      y: fromState.y - stateRadius * 1.55,
    };

    return {
      transition,
      fromState,
      toState,
      path: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
      label,
      labelPoint,
      labelWidth,
    };
  }

  const dx = toState.x - fromState.x;
  const dy = toState.y - fromState.y;
  const length = Math.max(Math.hypot(dx, dy), 1);
  const unit = {
    x: dx / length,
    y: dy / length,
  };
  const perpendicular = {
    x: -unit.y,
    y: unit.x,
  };

  const laneSpacing = 24;
  const reciprocalCurve = groupMeta.reciprocalExists ? 56 * groupMeta.reciprocalSign : 0;
  const laneCurve = (groupMeta.directionIndex - (groupMeta.directionCount - 1) / 2) * laneSpacing;
  const curveOffset = reciprocalCurve + laneCurve;

  const start = {
    x: fromState.x + unit.x * stateRadius,
    y: fromState.y + unit.y * stateRadius,
  };
  const end = {
    x: toState.x - unit.x * stateRadius,
    y: toState.y - unit.y * stateRadius,
  };
  const midpoint = {
    x: (start.x + end.x) / 2 + perpendicular.x * curveOffset,
    y: (start.y + end.y) / 2 + perpendicular.y * curveOffset,
  };
  const control1 = lerpPoint(start, midpoint, 0.72);
  const control2 = lerpPoint(end, midpoint, 0.72);
  const labelPoint = cubicBezierPoint(start, control1, control2, end, 0.5);

  return {
    transition,
    fromState,
    toState,
    path: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
    label,
    labelPoint,
    labelWidth,
  };
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

const props = withDefaults(
  defineProps<{
    graph: FSMGraph;
    history?: FSMHistory | null;
    graphVersion?: number;
    readonly?: boolean;
    gridEnabled?: boolean;
    snapToGrid?: boolean;
    minZoom?: number;
    maxZoom?: number;
    stateRadius?: number;
    gridSize?: number;
  }>(),
  {
    history: null,
    graphVersion: 0,
    readonly: false,
    gridEnabled: true,
    snapToGrid: false,
    minZoom: 0.3,
    maxZoom: 3,
    stateRadius: 44,
    gridSize: 32,
  },
);

const emit = defineEmits<{
  (event: "graph-change", payload: GraphChangePayload): void;
  (event: "selection-change", payload: SelectionPayload): void;
  (event: "viewport-change", payload: ViewportPayload): void;
  (event: "open-context-menu", payload: ContextMenuPayload): void;
  (event: "settings-change", payload: SettingsPayload): void;
  (event: "update:gridEnabled", value: boolean): void;
  (event: "update:snapToGrid", value: boolean): void;
}>();

const componentId = createComponentId();
const minorGridPatternId = `${componentId}_grid_minor`;
const majorGridPatternId = `${componentId}_grid_major`;
const arrowMarkerId = `${componentId}_arrow`;
const arrowMarkerSelectedId = `${componentId}_arrow_selected`;
const arrowMarkerDraftId = `${componentId}_arrow_draft`;

const containerRef = ref<HTMLDivElement | null>(null);
const svgRef = ref<SVGSVGElement | null>(null);
const stateNameInputRef = ref<HTMLInputElement | null>(null);
const transitionInputRef = ref<HTMLInputElement | null>(null);

const viewport = reactive({
  width: 1,
  height: 1,
  panX: 0,
  panY: 0,
  zoom: 1,
});

const stateList = ref<FSMState[]>([]);
const transitionList = ref<FSMTransition[]>([]);
const selectedStateIds = ref<Set<string>>(new Set());
const selectedTransitionIds = ref<Set<string>>(new Set());
const hoveredStateId = ref<string | null>(null);
const hoveredTransitionId = ref<string | null>(null);
const edgeDraftTargetStateId = ref<string | null>(null);
const operation = ref<CanvasOperation | null>(null);
const editing = ref<EditorState | null>(null);
const gridVisible = ref(props.gridEnabled);
const snapToGridEnabled = ref(props.snapToGrid);
const canvasHasFocus = ref(false);
const spacePressed = ref(false);
const resizeObserver = ref<ResizeObserver | null>(null);
const hasAutoFitted = ref(false);

const sceneTransform = computed(
  () => `translate(${viewport.panX} ${viewport.panY}) scale(${viewport.zoom})`,
);

const scaledGridSize = computed(() => Math.max(props.gridSize * viewport.zoom, 8));
const scaledMajorGridSize = computed(() => Math.max(props.gridSize * 4 * viewport.zoom, 24));

const minorGridOffset = computed(() => ({
  x: modulo(viewport.panX, scaledGridSize.value),
  y: modulo(viewport.panY, scaledGridSize.value),
}));

const majorGridOffset = computed(() => ({
  x: modulo(viewport.panX, scaledMajorGridSize.value),
  y: modulo(viewport.panY, scaledMajorGridSize.value),
}));

const zoomLabel = computed(() => `${Math.round(viewport.zoom * 100)}%`);

const transitionGeometries = computed(() => {
  const stateById = new Map(stateList.value.map((state) => [state.id, state]));
  const pairGroups = new Map<string, FSMTransition[]>();
  const directionGroups = new Map<string, FSMTransition[]>();

  for (const transition of transitionList.value) {
    if (!stateById.has(transition.from) || !stateById.has(transition.to) || transition.isSelfLoop) {
      continue;
    }

    const pairKey = [transition.from, transition.to].sort().join("::");
    const directionKey = `${transition.from}=>${transition.to}`;

    const pairGroup = pairGroups.get(pairKey) ?? [];
    pairGroup.push(transition);
    pairGroups.set(pairKey, pairGroup);

    const directionGroup = directionGroups.get(directionKey) ?? [];
    directionGroup.push(transition);
    directionGroups.set(directionKey, directionGroup);
  }

  return transitionList.value
    .map((transition) => {
      const fromState = stateById.get(transition.from);
      const toState = stateById.get(transition.to);

      if (!fromState || !toState) {
        return null;
      }

      if (transition.isSelfLoop) {
        return buildTransitionGeometry(
          transition,
          fromState,
          toState,
          props.stateRadius,
          {
            directionIndex: 0,
            directionCount: 1,
            reciprocalExists: false,
            reciprocalSign: 0,
          },
        );
      }

      const pairKey = [transition.from, transition.to].sort().join("::");
      const directionKey = `${transition.from}=>${transition.to}`;
      const directionGroup = directionGroups.get(directionKey) ?? [transition];
      const directionIndex = directionGroup.findIndex(
        (groupTransition) => groupTransition.id === transition.id,
      );
      const reciprocalExists = (pairGroups.get(pairKey) ?? []).some(
        (groupTransition) => groupTransition.id !== transition.id && groupTransition.from === transition.to,
      );

      return buildTransitionGeometry(
        transition,
        fromState,
        toState,
        props.stateRadius,
        {
          directionIndex: directionIndex >= 0 ? directionIndex : 0,
          directionCount: directionGroup.length,
          reciprocalExists,
          reciprocalSign: reciprocalExists
            ? (transition.from.localeCompare(transition.to) < 0 ? 1 : -1)
            : 0,
        },
      );
    })
    .filter((geometry): geometry is TransitionGeometry => Boolean(geometry));
});

const draftTransitionGeometry = computed(() => {
  if (!operation.value || operation.value.type !== "edge") {
    return null;
  }

  const sourceState = props.graph.getState(operation.value.sourceStateId);

  if (!sourceState) {
    return null;
  }

  const targetState = operation.value.targetStateId
    ? props.graph.getState(operation.value.targetStateId) ?? null
    : null;

  if (targetState) {
    return buildTransitionGeometry(
      new FSMTransition({
        from: sourceState.id,
        to: targetState.id,
        input: "",
      }),
      sourceState,
      targetState,
      props.stateRadius,
      {
        directionIndex: 0,
        directionCount: 1,
        reciprocalExists: Boolean(
          props.graph.listTransitions().find(
            (transition) => transition.from === targetState.id && transition.to === sourceState.id,
          ),
        ),
        reciprocalSign: sourceState.id.localeCompare(targetState.id) < 0 ? 1 : -1,
      },
    );
  }

  const pointerTarget = new FSMState({
    id: "__draft_target__",
    name: "__draft_target__",
    x: operation.value.currentWorld.x,
    y: operation.value.currentWorld.y,
  });

  return buildTransitionGeometry(
    new FSMTransition({
      from: sourceState.id,
      to: pointerTarget.id,
      input: "",
    }),
    sourceState,
    pointerTarget,
    props.stateRadius,
    {
      directionIndex: 0,
      directionCount: 1,
      reciprocalExists: false,
      reciprocalSign: 0,
    },
  );
});

const marqueeRect = computed(() => {
  if (!operation.value || operation.value.type !== "marquee") {
    return null;
  }

  return normalizeRect(operation.value.startWorld, operation.value.currentWorld);
});

const editorStyle = computed(() => {
  if (!editing.value) {
    return {};
  }

  return {
    left: `${editing.value.x}px`,
    top: `${editing.value.y}px`,
  };
});

watch(
  () => props.graph,
  () => {
    syncGraphState("refresh", false);
    if (!hasAutoFitted.value && stateList.value.length > 0) {
      nextTick(() => {
        fitToScreen();
        hasAutoFitted.value = true;
      });
    }
  },
  { immediate: true },
);

watch(
  () => props.graphVersion,
  () => {
    syncGraphState("refresh", false);
  },
);

watch(
  () => props.gridEnabled,
  (value) => {
    gridVisible.value = value;
  },
);

watch(
  () => props.snapToGrid,
  (value) => {
    snapToGridEnabled.value = value;
  },
);

onMounted(() => {
  if (typeof ResizeObserver !== "undefined" && containerRef.value) {
    resizeObserver.value = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (!entry) {
        return;
      }

      viewport.width = Math.max(Math.round(entry.contentRect.width), 1);
      viewport.height = Math.max(Math.round(entry.contentRect.height), 1);

      if (!hasAutoFitted.value) {
        if (stateList.value.length > 0) {
          fitToScreen();
        } else {
          centerCanvasOrigin();
        }
        hasAutoFitted.value = true;
      } else {
        emitViewportChange();
        syncEditorPosition();
      }
    });

    resizeObserver.value.observe(containerRef.value);
  }

  window.addEventListener("pointermove", handleWindowPointerMove);
  window.addEventListener("pointerup", handleWindowPointerUp);
  window.addEventListener("pointercancel", handleWindowPointerCancel);
  window.addEventListener("keydown", handleWindowKeydown);
  window.addEventListener("keyup", handleWindowKeyup);
});

onBeforeUnmount(() => {
  resizeObserver.value?.disconnect();
  window.removeEventListener("pointermove", handleWindowPointerMove);
  window.removeEventListener("pointerup", handleWindowPointerUp);
  window.removeEventListener("pointercancel", handleWindowPointerCancel);
  window.removeEventListener("keydown", handleWindowKeydown);
  window.removeEventListener("keyup", handleWindowKeyup);
});

function focusCanvas() {
  containerRef.value?.focus();
  canvasHasFocus.value = true;
}

function handleFocusOut() {
  queueMicrotask(() => {
    canvasHasFocus.value = containerRef.value?.contains(document.activeElement) ?? false;
  });
}

function centerCanvasOrigin() {
  viewport.panX = viewport.width / 2;
  viewport.panY = viewport.height / 2;
  viewport.zoom = 1;
  emitViewportChange();
}

function screenToLocalPoint(event: MouseEvent | PointerEvent | WheelEvent): Point {
  const rect = svgRef.value?.getBoundingClientRect();

  if (!rect) {
    return { x: 0, y: 0 };
  }

  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function localToWorldPoint(point: Point): Point {
  return {
    x: (point.x - viewport.panX) / viewport.zoom,
    y: (point.y - viewport.panY) / viewport.zoom,
  };
}

function worldToLocalPoint(point: Point): Point {
  return {
    x: point.x * viewport.zoom + viewport.panX,
    y: point.y * viewport.zoom + viewport.panY,
  };
}

function snapWorldPoint(point: Point): Point {
  if (!snapToGridEnabled.value) {
    return point;
  }

  return {
    x: Math.round(point.x / props.gridSize) * props.gridSize,
    y: Math.round(point.y / props.gridSize) * props.gridSize,
  };
}

function sanitizeSelection() {
  const nextStateSelection = new Set(
    Array.from(selectedStateIds.value).filter((stateId) => props.graph.hasState(stateId)),
  );
  const nextTransitionSelection = new Set(
    Array.from(selectedTransitionIds.value).filter((transitionId) => props.graph.hasTransition(transitionId)),
  );
  const changed =
    nextStateSelection.size !== selectedStateIds.value.size ||
    nextTransitionSelection.size !== selectedTransitionIds.value.size;

  selectedStateIds.value = nextStateSelection;
  selectedTransitionIds.value = nextTransitionSelection;

  if (editing.value?.kind === "state" && !props.graph.hasState(editing.value.stateId)) {
    editing.value = null;
  }

  if (
    editing.value?.kind === "transition" &&
    !props.graph.hasTransition(editing.value.transitionId)
  ) {
    editing.value = null;
  }

  if (changed) {
    emitSelectionChange();
  }
}

function syncGraphState(reason: ChangeReason, shouldEmitChange: boolean) {
  stateList.value = [...props.graph.listStates()];
  transitionList.value = [...props.graph.listTransitions()];
  sanitizeSelection();
  syncEditorPosition();

  if (shouldEmitChange) {
    emit("graph-change", {
      reason,
      snapshot: props.graph.toSnapshot(),
      graph: props.graph,
    });
  }
}

function emitSelectionChange() {
  emit("selection-change", {
    stateIds: Array.from(selectedStateIds.value),
    transitionIds: Array.from(selectedTransitionIds.value),
  });
}

function emitViewportChange() {
  emit("viewport-change", {
    panX: viewport.panX,
    panY: viewport.panY,
    zoom: viewport.zoom,
  });
}

function emitSettingsChange() {
  emit("update:gridEnabled", gridVisible.value);
  emit("update:snapToGrid", snapToGridEnabled.value);
  emit("settings-change", {
    gridEnabled: gridVisible.value,
    snapToGrid: snapToGridEnabled.value,
  });
}

function setSelection(stateIds: Iterable<string>, transitionIds: Iterable<string>) {
  selectedStateIds.value = new Set(stateIds);
  selectedTransitionIds.value = new Set(transitionIds);
  emitSelectionChange();
}

function clearSelection() {
  setSelection([], []);
}

function findStateAtWorldPoint(point: Point) {
  const tolerance = props.stateRadius + 8;

  for (const state of [...stateList.value].reverse()) {
    if (distanceBetween(state.position, point) <= tolerance) {
      return state;
    }
  }

  return undefined;
}

function getTransitionGeometry(transitionId: string) {
  return transitionGeometries.value.find((geometry) => geometry.transition.id === transitionId);
}

function getInitialArrowPath(state: FSMState) {
  const arrowStartX = state.x - props.stateRadius - 34;
  const arrowEndX = state.x - props.stateRadius - 6;
  return `M ${arrowStartX} ${state.y} L ${arrowEndX} ${state.y}`;
}

function getEdgeHandleIconPath(cx: number, cy: number) {
  return `M ${cx - 4} ${cy} L ${cx + 4} ${cy} M ${cx} ${cy - 4} L ${cx} ${cy + 4}`;
}

function formatStateOutput(output: string | null) {
  const normalizedOutput = output?.trim() ?? "";
  return normalizedOutput.length > 0 ? `out: ${normalizedOutput}` : "out: -";
}

function setZoomAroundLocalPoint(nextZoom: number, localAnchor: Point) {
  const clampedZoom = clamp(nextZoom, props.minZoom, props.maxZoom);
  const worldAnchor = localToWorldPoint(localAnchor);

  viewport.zoom = clampedZoom;
  viewport.panX = localAnchor.x - worldAnchor.x * viewport.zoom;
  viewport.panY = localAnchor.y - worldAnchor.y * viewport.zoom;
  emitViewportChange();
  syncEditorPosition();
}

function fitToScreen() {
  if (stateList.value.length === 0) {
    centerCanvasOrigin();
    return;
  }

  const padding = 120;
  const minX = Math.min(...stateList.value.map((state) => state.x - props.stateRadius));
  const maxX = Math.max(...stateList.value.map((state) => state.x + props.stateRadius));
  const minY = Math.min(...stateList.value.map((state) => state.y - props.stateRadius));
  const maxY = Math.max(...stateList.value.map((state) => state.y + props.stateRadius));
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);

  const nextZoom = clamp(
    Math.min(
      (viewport.width - padding * 2) / width,
      (viewport.height - padding * 2) / height,
      props.maxZoom,
    ),
    props.minZoom,
    props.maxZoom,
  );

  viewport.zoom = nextZoom;
  viewport.panX = viewport.width / 2 - (minX + width / 2) * viewport.zoom;
  viewport.panY = viewport.height / 2 - (minY + height / 2) * viewport.zoom;
  emitViewportChange();
  syncEditorPosition();
}

function refresh() {
  syncGraphState("refresh", false);
}

function toggleGrid() {
  gridVisible.value = !gridVisible.value;
  emitSettingsChange();
}

function toggleSnapToGrid() {
  snapToGridEnabled.value = !snapToGridEnabled.value;
  emitSettingsChange();
}

function syncEditorPosition() {
  if (!editing.value) {
    return;
  }

  if (editing.value.kind === "state") {
    const state = props.graph.getState(editing.value.stateId);

    if (!state) {
      editing.value = null;
      return;
    }

    const local = worldToLocalPoint({
      x: state.x + props.stateRadius + 18,
      y: state.y - props.stateRadius - 12,
    });
    editing.value.x = local.x;
    editing.value.y = local.y;
    return;
  }

  const geometry = getTransitionGeometry(editing.value.transitionId);

  if (!geometry) {
    editing.value = null;
    return;
  }

  const local = worldToLocalPoint({
    x: geometry.labelPoint.x + 16,
    y: geometry.labelPoint.y - 16,
  });
  editing.value.x = local.x;
  editing.value.y = local.y;
}

function closeEditor() {
  editing.value = null;
}

function openStateEditor(stateId: string) {
  const state = props.graph.getState(stateId);

  if (!state) {
    return;
  }

  const local = worldToLocalPoint({
    x: state.x + props.stateRadius + 18,
    y: state.y - props.stateRadius - 12,
  });

  editing.value = {
    kind: "state",
    stateId,
    x: local.x,
    y: local.y,
    name: state.name,
    output: state.output ?? "",
    isInitial: state.isInitial,
    isFinal: state.isFinal,
  };

  nextTick(() => {
    stateNameInputRef.value?.focus();
    stateNameInputRef.value?.select();
  });
}

function openTransitionEditor(transitionId: string) {
  const transition = props.graph.getTransition(transitionId);
  const geometry = getTransitionGeometry(transitionId);

  if (!transition || !geometry) {
    return;
  }

  const local = worldToLocalPoint({
    x: geometry.labelPoint.x + 16,
    y: geometry.labelPoint.y - 16,
  });

  editing.value = {
    kind: "transition",
    transitionId,
    x: local.x,
    y: local.y,
    input: transition.input ?? "",
  };

  nextTick(() => {
    transitionInputRef.value?.focus();
    transitionInputRef.value?.select();
  });
}

function runMutation<TResult>(
  reason: ChangeReason,
  label: string,
  mutator: (graph: FSMGraph) => TResult,
): TResult | undefined {
  if (props.readonly) {
    return undefined;
  }

  const result = props.history
    ? props.history.execute(label, mutator).result
    : mutator(props.graph);

  syncGraphState(reason, true);
  return result;
}

function beginHistoryTransaction(label: string) {
  if (!props.history) {
    return;
  }

  if (props.history.activeTransaction) {
    props.history.rollbackTransaction();
  }

  props.history.beginTransaction(label);
}

function commitHistoryTransaction(label: string) {
  if (!props.history || !props.history.activeTransaction) {
    return;
  }

  props.history.commitTransaction({ label });
}

function rollbackHistoryTransaction() {
  if (!props.history || !props.history.activeTransaction) {
    return;
  }

  props.history.rollbackTransaction();
}

function undo() {
  if (!props.history) {
    return;
  }

  const entry = props.history.undo();

  if (!entry) {
    return;
  }

  syncGraphState("undo", true);
}

function redo() {
  if (!props.history) {
    return;
  }

  const entry = props.history.redo();

  if (!entry) {
    return;
  }

  syncGraphState("redo", true);
}

function deleteSelection() {
  if (props.readonly) {
    return;
  }

  const stateIds = Array.from(selectedStateIds.value);
  const transitionIds = Array.from(selectedTransitionIds.value).filter(
    (transitionId) =>
      !stateIds.some((stateId) => {
        const transition = props.graph.getTransition(transitionId);
        return transition?.from === stateId || transition?.to === stateId;
      }),
  );

  if (stateIds.length === 0 && transitionIds.length === 0) {
    return;
  }

  runMutation("delete-selection", "Delete selection", (graph) => {
    for (const transitionId of transitionIds) {
      graph.removeTransition(transitionId);
    }

    for (const stateId of stateIds) {
      graph.removeState(stateId);
    }
  });

  clearSelection();
}

async function handleBackgroundDoubleClick(event: MouseEvent) {
  if (props.readonly) {
    return;
  }

  focusCanvas();
  closeEditor();

  const world = snapWorldPoint(localToWorldPoint(screenToLocalPoint(event)));
  const createdState = runMutation("create-state", "Create state", (graph) =>
    graph.createState({
      x: world.x,
      y: world.y,
      output: "0",
    }),
  );

  if (!(createdState instanceof FSMState)) {
    return;
  }

  setSelection([createdState.id], []);

  if (stateList.value.length === 1) {
    fitToScreen();
  }

  await nextTick();
  openStateEditor(createdState.id);
}

function handleCanvasContextMenu(event: MouseEvent) {
  focusCanvas();
  emit("open-context-menu", {
    x: event.clientX,
    y: event.clientY,
    targetType: "canvas",
  });
}

function handleStateContextMenu(stateId: string, event: MouseEvent) {
  focusCanvas();

  if (!selectedStateIds.value.has(stateId)) {
    setSelection([stateId], []);
  }

  emit("open-context-menu", {
    x: event.clientX,
    y: event.clientY,
    targetType: "state",
    targetId: stateId,
  });
}

function handleTransitionContextMenu(transitionId: string, event: MouseEvent) {
  focusCanvas();

  if (!selectedTransitionIds.value.has(transitionId)) {
    setSelection([], [transitionId]);
  }

  emit("open-context-menu", {
    x: event.clientX,
    y: event.clientY,
    targetType: "transition",
    targetId: transitionId,
  });
}

function handleBackgroundPointerDown(event: PointerEvent) {
  focusCanvas();
  closeEditor();

  if (event.button === 2) {
    return;
  }

  const local = screenToLocalPoint(event);
  const world = localToWorldPoint(local);

  if (event.button === 1 || spacePressed.value) {
    event.preventDefault();
    operation.value = {
      type: "pan",
      pointerId: event.pointerId,
      startLocal: local,
      startPan: {
        x: viewport.panX,
        y: viewport.panY,
      },
    };
    return;
  }

  if (event.button !== 0) {
    return;
  }

  operation.value = {
    type: "marquee",
    pointerId: event.pointerId,
    startWorld: world,
    currentWorld: world,
    appendSelection: event.shiftKey,
    initialStateSelection: Array.from(selectedStateIds.value),
    initialTransitionSelection: Array.from(selectedTransitionIds.value),
    moved: false,
  };
}

function handleStatePointerDown(stateId: string, event: PointerEvent) {
  focusCanvas();
  closeEditor();

  if (event.button === 2) {
    return;
  }

  if (event.button === 1 || spacePressed.value) {
    const local = screenToLocalPoint(event);
    operation.value = {
      type: "pan",
      pointerId: event.pointerId,
      startLocal: local,
      startPan: {
        x: viewport.panX,
        y: viewport.panY,
      },
    };
    return;
  }

  if (event.button !== 0) {
    return;
  }

  if (event.shiftKey) {
    const nextSelection = new Set(selectedStateIds.value);

    if (nextSelection.has(stateId)) {
      nextSelection.delete(stateId);
    } else {
      nextSelection.add(stateId);
    }

    selectedStateIds.value = nextSelection;
    selectedTransitionIds.value = new Set();
    emitSelectionChange();
    return;
  }

  const nextSelectedIds = selectedStateIds.value.has(stateId)
    ? Array.from(selectedStateIds.value)
    : [stateId];

  setSelection(nextSelectedIds, []);

  const moveLabel =
    nextSelectedIds.length === 1 ? "Move state" : `Move ${nextSelectedIds.length} states`;
  beginHistoryTransaction(moveLabel);

  const pointerWorld = localToWorldPoint(screenToLocalPoint(event));
  const startPositions = Object.fromEntries(
    nextSelectedIds.map((selectedStateId) => {
      const state = props.graph.getState(selectedStateId);
      return [selectedStateId, { x: state?.x ?? 0, y: state?.y ?? 0 }];
    }),
  );

  operation.value = {
    type: "drag-states",
    pointerId: event.pointerId,
    startWorld: pointerWorld,
    stateIds: nextSelectedIds,
    startPositions,
    moved: false,
  };
}

function handleEdgeHandlePointerDown(stateId: string, event: PointerEvent) {
  if (props.readonly || event.button !== 0) {
    return;
  }

  focusCanvas();
  closeEditor();

  if (!selectedStateIds.value.has(stateId) || selectedStateIds.value.size !== 1) {
    setSelection([stateId], []);
  }

  const pointerWorld = localToWorldPoint(screenToLocalPoint(event));

  operation.value = {
    type: "edge",
    pointerId: event.pointerId,
    sourceStateId: stateId,
    startWorld: pointerWorld,
    currentWorld: pointerWorld,
    targetStateId: null,
  };
}

function handleTransitionPointerDown(transitionId: string, event: PointerEvent) {
  focusCanvas();
  closeEditor();

  if (event.button === 2) {
    return;
  }

  if (event.button !== 0) {
    return;
  }

  if (event.shiftKey) {
    const nextSelection = new Set(selectedTransitionIds.value);

    if (nextSelection.has(transitionId)) {
      nextSelection.delete(transitionId);
    } else {
      nextSelection.add(transitionId);
    }

    selectedStateIds.value = new Set();
    selectedTransitionIds.value = nextSelection;
    emitSelectionChange();
    return;
  }

  setSelection([], [transitionId]);
}

function updateMarqueeSelection(marquee: MarqueeOperation) {
  const rect = normalizeRect(marquee.startWorld, marquee.currentWorld);
  const nextStateIds = marquee.appendSelection
    ? new Set(marquee.initialStateSelection)
    : new Set<string>();
  const nextTransitionIds = marquee.appendSelection
    ? new Set(marquee.initialTransitionSelection)
    : new Set<string>();

  for (const state of stateList.value) {
    const withinRect =
      state.x >= rect.x &&
      state.x <= rect.x + rect.width &&
      state.y >= rect.y &&
      state.y <= rect.y + rect.height;

    if (withinRect) {
      nextStateIds.add(state.id);
    }
  }

  for (const geometry of transitionGeometries.value) {
    const withinRect =
      geometry.labelPoint.x >= rect.x &&
      geometry.labelPoint.x <= rect.x + rect.width &&
      geometry.labelPoint.y >= rect.y &&
      geometry.labelPoint.y <= rect.y + rect.height;

    if (withinRect) {
      nextTransitionIds.add(geometry.transition.id);
    }
  }

  selectedStateIds.value = nextStateIds;
  selectedTransitionIds.value = nextTransitionIds;
  emitSelectionChange();
}

function handleWindowPointerMove(event: PointerEvent) {
  if (!operation.value || operation.value.pointerId !== event.pointerId) {
    return;
  }

  if (operation.value.type === "pan") {
    const local = screenToLocalPoint(event);
    viewport.panX = operation.value.startPan.x + (local.x - operation.value.startLocal.x);
    viewport.panY = operation.value.startPan.y + (local.y - operation.value.startLocal.y);
    emitViewportChange();
    syncEditorPosition();
    return;
  }

  if (operation.value.type === "drag-states") {
    const pointerWorld = localToWorldPoint(screenToLocalPoint(event));
    const dx = pointerWorld.x - operation.value.startWorld.x;
    const dy = pointerWorld.y - operation.value.startWorld.y;

    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      operation.value.moved = true;
    }

    for (const stateId of operation.value.stateIds) {
      const startPosition = operation.value.startPositions[stateId];

      if (!startPosition) {
        continue;
      }

      const nextPoint = snapWorldPoint({
        x: startPosition.x + dx,
        y: startPosition.y + dy,
      });

      props.graph.updateState(stateId, {
        x: nextPoint.x,
        y: nextPoint.y,
      });
    }

    syncGraphState("drag-state", true);
    return;
  }

  if (operation.value.type === "marquee") {
    const pointerWorld = localToWorldPoint(screenToLocalPoint(event));

    if (distanceBetween(operation.value.startWorld, pointerWorld) > 4 / viewport.zoom) {
      operation.value.moved = true;
    }

    operation.value.currentWorld = pointerWorld;
    updateMarqueeSelection(operation.value);
    return;
  }

  if (operation.value.type === "edge") {
    const pointerWorld = localToWorldPoint(screenToLocalPoint(event));
    operation.value.currentWorld = pointerWorld;
    edgeDraftTargetStateId.value = findStateAtWorldPoint(pointerWorld)?.id ?? null;
    operation.value.targetStateId = edgeDraftTargetStateId.value;
  }
}

function finalizeStateDrag(dragOperation: DragStatesOperation) {
  if (!props.history) {
    syncGraphState("drag-state", true);
    return;
  }

  if (dragOperation.moved) {
    commitHistoryTransaction(
      dragOperation.stateIds.length === 1
        ? "Move state"
        : `Move ${dragOperation.stateIds.length} states`,
    );
  } else {
    rollbackHistoryTransaction();
  }

  syncGraphState("drag-state", true);
}

async function finalizeEdgeCreation(edgeOperation: EdgeOperation) {
  const targetStateId = edgeOperation.targetStateId ?? edgeDraftTargetStateId.value;
  edgeDraftTargetStateId.value = null;

  if (!targetStateId || props.readonly) {
    return;
  }

  const transition = runMutation("create-transition", "Create transition", (graph) =>
    graph.createTransition({
      from: edgeOperation.sourceStateId,
      to: targetStateId,
      input: "",
    }),
  );

  if (!(transition instanceof FSMTransition)) {
    return;
  }

  setSelection([], [transition.id]);
  await nextTick();
  openTransitionEditor(transition.id);
}

function finalizeMarquee(marqueeOperation: MarqueeOperation) {
  if (!marqueeOperation.moved && !marqueeOperation.appendSelection) {
    clearSelection();
  }
}

function handleWindowPointerUp(event: PointerEvent) {
  if (!operation.value || operation.value.pointerId !== event.pointerId) {
    return;
  }

  const currentOperation = operation.value;
  operation.value = null;

  if (currentOperation.type === "drag-states") {
    finalizeStateDrag(currentOperation);
    return;
  }

  if (currentOperation.type === "marquee") {
    finalizeMarquee(currentOperation);
    return;
  }

  if (currentOperation.type === "edge") {
    void finalizeEdgeCreation(currentOperation);
    return;
  }

  if (currentOperation.type === "pan") {
    emitViewportChange();
  }
}

function handleWindowPointerCancel(event: PointerEvent) {
  if (!operation.value || operation.value.pointerId !== event.pointerId) {
    return;
  }

  if (operation.value.type === "drag-states") {
    rollbackHistoryTransaction();
    syncGraphState("drag-state", true);
  }

  edgeDraftTargetStateId.value = null;
  operation.value = null;
}

function handleWheel(event: WheelEvent) {
  focusCanvas();

  const zoomDelta = Math.exp(-event.deltaY * 0.0015);
  const local = screenToLocalPoint(event);
  setZoomAroundLocalPoint(viewport.zoom * zoomDelta, local);
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (isEditableTarget(event.target)) {
    return;
  }

  if (!canvasHasFocus.value && !editing.value) {
    return;
  }

  if (event.code === "Space") {
    spacePressed.value = true;
    event.preventDefault();
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    deleteSelection();
    return;
  }

  const ctrlOrMeta = event.ctrlKey || event.metaKey;

  if (ctrlOrMeta && event.key.toLowerCase() === "z") {
    event.preventDefault();

    if (event.shiftKey) {
      redo();
    } else {
      undo();
    }
    return;
  }

  if (ctrlOrMeta && event.key.toLowerCase() === "y") {
    event.preventDefault();
    redo();
    return;
  }

  if (event.key === "Escape") {
    if (editing.value) {
      closeEditor();
      return;
    }

    if (operation.value?.type === "drag-states") {
      rollbackHistoryTransaction();
      syncGraphState("drag-state", true);
    }

    operation.value = null;
    edgeDraftTargetStateId.value = null;
    clearSelection();
  }
}

function handleWindowKeyup(event: KeyboardEvent) {
  if (event.code === "Space") {
    spacePressed.value = false;
  }
}

function handleStateKeydown(stateId: string, event: KeyboardEvent) {
  if (event.key === "Enter") {
    event.preventDefault();
    openStateEditor(stateId);
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();

    if (!selectedStateIds.value.has(stateId)) {
      setSelection([stateId], []);
    }

    deleteSelection();
  }
}

function handleTransitionKeydown(transitionId: string, event: KeyboardEvent) {
  if (event.key === "Enter") {
    event.preventDefault();
    openTransitionEditor(transitionId);
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();

    if (!selectedTransitionIds.value.has(transitionId)) {
      setSelection([], [transitionId]);
    }

    deleteSelection();
  }
}

function handleTransitionLabelKeydown(transitionId: string, event: KeyboardEvent) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openTransitionEditor(transitionId);
  }
}

function handleEdgeHandleKeydown(stateId: string, event: KeyboardEvent) {
  if (event.key !== "Enter" && event.key !== " ") {
    return;
  }

  event.preventDefault();

  if (props.readonly) {
    return;
  }

  const state = props.graph.getState(stateId);

  if (!state) {
    return;
  }

  const transition = runMutation("create-transition", "Create self-loop transition", (graph) =>
    graph.createTransition({
      from: stateId,
      to: stateId,
      input: "",
    }),
  );

  if (!(transition instanceof FSMTransition)) {
    return;
  }

  setSelection([], [transition.id]);
  nextTick(() => {
    openTransitionEditor(transition.id);
  });
}

function saveStateEditor() {
  const editor = editing.value;

  if (!editor || editor.kind !== "state") {
    return;
  }

  const normalizedName = editor.name.trim();

  if (!normalizedName) {
    stateNameInputRef.value?.focus();
    return;
  }

  runMutation("update-state", "Edit state", (graph) =>
    graph.updateState(editor.stateId, {
      name: normalizedName,
      output: editor.output.trim(),
      isInitial: editor.isInitial,
      isFinal: editor.isFinal,
    }),
  );

  closeEditor();
}

function saveTransitionEditor() {
  const editor = editing.value;

  if (!editor || editor.kind !== "transition") {
    return;
  }

  runMutation("update-transition", "Edit transition", (graph) =>
    graph.updateTransition(editor.transitionId, {
      input: editor.input.trim(),
    }),
  );

  closeEditor();
}

defineExpose({
  fitToScreen,
  refresh,
  undo,
  redo,
  clearSelection,
  openStateEditor,
  openTransitionEditor,
  getSvgElement: () => svgRef.value,
  getContainerElement: () => containerRef.value,
});
</script>

<style scoped>
.fsm-canvas {
  --fsm-bg: var(--bg-circuit, #eef2f6);
  --fsm-panel: var(--bg-primary-moz, rgba(47, 47, 47, 0.92));
  --fsm-panel-strong: var(--bg-navbar, #454545);
  --fsm-panel-border: var(--br-primary, #ffffff);
  --fsm-text: var(--text, #111827);
  --fsm-text-inverse: var(--text-lite, #ffffff);
  --fsm-muted: rgba(148, 163, 184, 0.35);
  --fsm-grid-strong: rgba(100, 116, 139, 0.38);
  --fsm-primary: var(--primary, #454545);
  --fsm-node-fill: #d6f0e3;
  --fsm-node-stroke: #2f6f56;
  --fsm-selection: #3b82f6;
  --fsm-danger: #ef4444;
  --fsm-success: #10b981;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background:
    radial-gradient(circle at top left, rgba(255, 255, 255, 0.75), transparent 28%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.35), transparent 20%),
    var(--fsm-bg);
  color: var(--fsm-text);
  outline: none;
  user-select: none;
}

.fsm-canvas--space-pan {
  cursor: grab;
}

.fsm-canvas__surface {
  width: 100%;
  height: 100%;
  display: block;
}

.fsm-canvas__backdrop {
  fill: transparent;
}

.fsm-canvas__grid-line {
  fill: none;
  stroke: var(--fsm-muted);
  stroke-width: 1;
}

.fsm-canvas__grid-line--major {
  stroke: var(--fsm-grid-strong);
}

.fsm-canvas__arrow {
  fill: var(--fsm-text);
}

.fsm-canvas__arrow--selected {
  fill: var(--fsm-selection);
}

.fsm-canvas__arrow--draft {
  fill: var(--fsm-success);
}

.fsm-canvas__transition-path {
  fill: none;
  stroke: var(--fsm-text);
  stroke-width: 2.2;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__transition-path--selected {
  stroke: var(--fsm-selection);
}

.fsm-canvas__transition-path--draft {
  stroke: var(--fsm-success);
  stroke-dasharray: 6 4;
}

.fsm-canvas__transition-hitbox {
  fill: none;
  stroke: transparent;
  stroke-width: 18;
  vector-effect: non-scaling-stroke;
  cursor: pointer;
}

.fsm-canvas__edge-label {
  cursor: pointer;
}

.fsm-canvas__edge-label-chip {
  fill: rgba(255, 255, 255, 0.92);
  stroke: rgba(15, 23, 42, 0.15);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__edge-label-text {
  font-size: 12px;
  font-weight: 700;
  dominant-baseline: middle;
  fill: var(--fsm-text);
  pointer-events: none;
}

.fsm-canvas__state {
  cursor: pointer;
}

.fsm-canvas__state-body {
  fill: var(--fsm-node-fill);
  stroke: var(--fsm-node-stroke);
  stroke-width: 2.5;
}

.fsm-canvas__state-body--inner {
  fill: none;
  stroke-width: 1.8;
}

.fsm-canvas__state-selection-ring {
  fill: none;
  stroke: var(--fsm-selection);
  stroke-width: 2.4;
  stroke-dasharray: 3 2;
}

.fsm-canvas__state-name,
.fsm-canvas__state-output {
  font-family: inherit;
  pointer-events: none;
}

.fsm-canvas__state-name {
  font-size: 15px;
  font-weight: 800;
  fill: var(--fsm-text);
  dominant-baseline: middle;
}

.fsm-canvas__state-output {
  font-size: 11px;
  font-weight: 700;
  fill: rgba(17, 24, 39, 0.78);
  dominant-baseline: middle;
  transform: translateY(16px);
}

.fsm-canvas__initial-arrow {
  fill: none;
  stroke: var(--fsm-text);
  stroke-width: 2.2;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__edge-handle {
  fill: #ffffff;
  stroke: var(--fsm-node-stroke);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__edge-handle-icon {
  fill: none;
  stroke: var(--fsm-node-stroke);
  stroke-width: 1.7;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__state.is-hovered .fsm-canvas__edge-handle,
.fsm-canvas__state.is-selected .fsm-canvas__edge-handle {
  fill: #eff6ff;
  stroke: var(--fsm-selection);
}

.fsm-canvas__state.is-hovered .fsm-canvas__edge-handle-icon,
.fsm-canvas__state.is-selected .fsm-canvas__edge-handle-icon {
  stroke: var(--fsm-selection);
}

.fsm-canvas__state.is-drop-target .fsm-canvas__state-body {
  stroke: var(--fsm-success);
  stroke-width: 3;
}

.fsm-canvas__marquee {
  fill: rgba(59, 130, 246, 0.12);
  stroke: rgba(59, 130, 246, 0.8);
  stroke-width: 1.6;
  vector-effect: non-scaling-stroke;
}

.fsm-canvas__hud {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem;
  border-radius: 0.85rem;
  backdrop-filter: blur(10px);
  background: rgba(69, 69, 69, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 14px 28px rgba(15, 23, 42, 0.18);
}

.fsm-canvas__hud-button {
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--fsm-text-inverse);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1;
  padding: 0.45rem 0.8rem;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    transform 0.16s ease;
}

.fsm-canvas__hud-button:hover,
.fsm-canvas__hud-button:focus-visible,
.fsm-canvas__hud-button.is-active {
  background: rgba(59, 130, 246, 0.22);
  border-color: rgba(96, 165, 250, 0.8);
  transform: translateY(-1px);
  outline: none;
}

.fsm-canvas__hud-zoom {
  min-width: 3rem;
  text-align: center;
  color: var(--fsm-text-inverse);
  font-size: 0.75rem;
  font-weight: 800;
}

.fsm-canvas__empty {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(28rem, calc(100% - 3rem));
  transform: translate(-50%, -50%);
  padding: 1.2rem 1.3rem;
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(148, 163, 184, 0.35);
  box-shadow: 0 22px 32px rgba(15, 23, 42, 0.12);
  text-align: center;
  pointer-events: none;
}

.fsm-canvas__empty-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: var(--fsm-text);
}

.fsm-canvas__empty-copy {
  margin: 0.45rem 0 0;
  font-size: 0.88rem;
  line-height: 1.5;
  color: rgba(30, 41, 59, 0.82);
}

.fsm-canvas__editor {
  position: absolute;
  z-index: 6;
  width: 16rem;
  display: grid;
  gap: 0.7rem;
  padding: 0.9rem;
  border-radius: 0.9rem;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(148, 163, 184, 0.35);
  box-shadow: 0 20px 40px rgba(15, 23, 42, 0.18);
}

.fsm-canvas__editor-field {
  display: grid;
  gap: 0.35rem;
}

.fsm-canvas__editor-label {
  font-size: 0.74rem;
  font-weight: 800;
  color: rgba(30, 41, 59, 0.92);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.fsm-canvas__editor-input {
  width: 100%;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 0.7rem;
  padding: 0.62rem 0.72rem;
  font-size: 0.92rem;
  color: var(--fsm-text);
  background: rgba(248, 250, 252, 0.85);
}

.fsm-canvas__editor-input:focus {
  outline: 2px solid rgba(59, 130, 246, 0.35);
  border-color: rgba(59, 130, 246, 0.68);
}

.fsm-canvas__editor-check {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.86rem;
  font-weight: 600;
  color: rgba(30, 41, 59, 0.92);
}

.fsm-canvas__editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.55rem;
}

.fsm-canvas__editor-button {
  border: none;
  border-radius: 999px;
  background: #2563eb;
  color: #ffffff;
  font-size: 0.82rem;
  font-weight: 800;
  padding: 0.52rem 0.9rem;
}

.fsm-canvas__editor-button--ghost {
  background: rgba(148, 163, 184, 0.18);
  color: var(--fsm-text);
}

.fsm-canvas__editor-button:hover,
.fsm-canvas__editor-button:focus-visible {
  filter: brightness(0.96);
  outline: none;
}
</style>
