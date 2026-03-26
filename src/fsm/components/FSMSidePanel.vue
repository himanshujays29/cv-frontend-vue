<template>
  <aside
    class="fsm-side-panel"
    :class="{ 'is-collapsed': localCollapsed }"
    :style="panelStyle"
    aria-label="FSM synthesis report"
  >
    <button
      v-if="localCollapsed"
      type="button"
      class="fsm-side-panel__collapsed-toggle"
      aria-label="Open synthesis report"
      @click="setCollapsed(false)"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M7 4.2 12.8 10 7 15.8l1.4 1.4 7.2-7.2L8.4 2.8 7 4.2Zm-4 0L8.8 10 3 15.8l1.4 1.4 7.2-7.2L4.4 2.8 3 4.2Z"
          fill="currentColor"
        />
      </svg>
      <span>Report</span>
    </button>

    <template v-else>
      <header class="fsm-side-panel__header">
        <div class="fsm-side-panel__header-copy">
          <p class="fsm-side-panel__eyebrow">Synthesis Report</p>
          <h2 class="fsm-side-panel__title">{{ panelTitle }}</h2>
          <p class="fsm-side-panel__subtitle">{{ panelSubtitle }}</p>
        </div>

        <div class="fsm-side-panel__header-actions">
          <button
            type="button"
            class="fsm-side-panel__collapse-button"
            aria-label="Collapse synthesis report"
            @click="setCollapsed(true)"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M12.6 3 5.4 10l7.2 7 1.4-1.4L8.2 10l5.8-5.6L12.6 3Z" fill="currentColor" />
            </svg>
          </button>
        </div>
      </header>

      <div v-if="result" class="fsm-side-panel__summary-strip">
        <span class="fsm-side-panel__summary-chip">{{ result.graph.states.length }} states</span>
        <span class="fsm-side-panel__summary-chip">{{ result.stateBitCount }} FFs</span>
        <span class="fsm-side-panel__summary-chip">{{ result.inputBitCount }} input bits</span>
        <span class="fsm-side-panel__summary-chip">{{ result.outputBitCount }} output bits</span>
      </div>

      <nav class="fsm-side-panel__tabs" role="tablist" aria-label="Synthesis report tabs">
        <button
          v-for="tab in resolvedTabs"
          :id="getTabId(tab.key)"
          :key="tab.key"
          type="button"
          class="fsm-side-panel__tab"
          :class="{ 'is-active': localActiveTab === tab.key }"
          role="tab"
          :aria-selected="localActiveTab === tab.key"
          :aria-controls="getPanelId(tab.key)"
          :title="tab.ariaLabel ?? tab.title"
          @click="setActiveTab(tab.key)"
        >
          <span class="fsm-side-panel__tab-label">{{ tab.title }}</span>
          <span
            v-if="tab.badge !== undefined && tab.badge !== null"
            class="fsm-side-panel__tab-badge"
          >
            {{ tab.badge }}
          </span>
        </button>
      </nav>

      <div class="fsm-side-panel__body">
        <section
          v-for="tab in resolvedTabs"
          :id="getPanelId(tab.key)"
          :key="tab.key"
          class="fsm-side-panel__tabpanel"
          :class="{ 'is-active': localActiveTab === tab.key }"
          role="tabpanel"
          :aria-labelledby="getTabId(tab.key)"
          :hidden="localActiveTab !== tab.key"
        >
          <div v-if="!result" class="fsm-side-panel__empty-state">
            <p class="fsm-side-panel__empty-title">Synthesis results will appear here.</p>
            <p class="fsm-side-panel__empty-copy">
              Once the Moore machine passes validation and synthesis runs, this panel will show the
              encoding table, truth tables, Boolean expressions, and a compact circuit preview.
            </p>
          </div>

          <template v-else>
            <template v-if="tab.key === 'encoding'">
              <div class="fsm-side-panel__section-head">
                <h3>State Encoding</h3>
                <p>Binary state assignment and Moore outputs.</p>
              </div>

              <div class="fsm-side-panel__table-shell">
                <table class="fsm-side-panel__table">
                  <thead>
                    <tr>
                      <th scope="col">State</th>
                      <th scope="col">Code</th>
                      <th scope="col">Output</th>
                      <th scope="col">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in result.encodingTable" :key="row.stateId">
                      <td>
                        <div class="fsm-side-panel__cell-stack">
                          <strong>{{ row.stateName }}</strong>
                          <span>{{ row.stateId }}</span>
                        </div>
                      </td>
                      <td>
                        <code>{{ formatBinaryCode(row.code) }}</code>
                      </td>
                      <td>
                        <code>{{ formatBinaryCode(row.output) }}</code>
                      </td>
                      <td>
                        <div class="fsm-side-panel__inline-badges">
                          <span
                            v-if="row.isInitial"
                            class="fsm-side-panel__status-badge fsm-side-panel__status-badge--initial"
                          >
                            Initial
                          </span>
                          <span
                            v-if="row.isFinal"
                            class="fsm-side-panel__status-badge fsm-side-panel__status-badge--final"
                          >
                            Final
                          </span>
                          <span
                            v-if="!row.isInitial && !row.isFinal"
                            class="fsm-side-panel__status-badge"
                          >
                            Standard
                          </span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>

            <template v-else-if="tab.key === 'transition'">
              <div class="fsm-side-panel__section-head">
                <h3>Transition Truth Table</h3>
                <p>Current state and input combinations mapped to next-state codes.</p>
              </div>

              <div class="fsm-side-panel__table-shell">
                <table class="fsm-side-panel__table">
                  <thead>
                    <tr>
                      <th scope="col">Current State</th>
                      <th scope="col">State Bits</th>
                      <th scope="col">Input</th>
                      <th scope="col">Input Bits</th>
                      <th scope="col">Next State</th>
                      <th scope="col">Next Bits</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in result.transitionTable" :key="row.transitionId">
                      <td>{{ row.fromStateName }}</td>
                      <td>
                        <code>{{ formatBinaryCode(row.fromStateCode) }}</code>
                      </td>
                      <td>
                        <code>{{ row.inputSymbol }}</code>
                      </td>
                      <td>
                        <code>{{ formatBitArray(row.inputBits) }}</code>
                      </td>
                      <td>{{ row.toStateName }}</td>
                      <td>
                        <code>{{ formatBinaryCode(row.toStateCode) }}</code>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div class="fsm-side-panel__section-head fsm-side-panel__section-head--secondary">
                <h3>Output Truth Table</h3>
                <p>Moore outputs derived only from the current encoded state.</p>
              </div>

              <div class="fsm-side-panel__table-shell">
                <table class="fsm-side-panel__table">
                  <thead>
                    <tr>
                      <th scope="col">State</th>
                      <th scope="col">State Bits</th>
                      <th scope="col">Output</th>
                      <th scope="col">Output Bits</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in result.outputTable" :key="row.stateId">
                      <td>{{ row.stateName }}</td>
                      <td>
                        <code>{{ formatBinaryCode(row.stateCode) }}</code>
                      </td>
                      <td>
                        <code>{{ formatBinaryCode(row.output) }}</code>
                      </td>
                      <td>
                        <code>{{ formatBitArray(row.outputBits) }}</code>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>

            <template v-else-if="tab.key === 'expressions'">
              <div class="fsm-side-panel__section-head">
                <h3>Boolean Expressions</h3>
                <p>Minimized next-state, output, and D-input equations.</p>
              </div>

              <div class="fsm-side-panel__expression-groups">
                <section class="fsm-side-panel__expression-group">
                  <header class="fsm-side-panel__expression-header">
                    <h4>Next-State Logic</h4>
                    <span>{{ result.nextStateLogic.length }} equations</span>
                  </header>
                  <article
                    v-for="logic in result.nextStateLogic"
                    :key="logic.signalName"
                    class="fsm-side-panel__expression-card"
                  >
                    <p
                      class="fsm-side-panel__expression"
                      v-html="formatEquationHtml(logic.equation)"
                    />
                    <p class="fsm-side-panel__expression-meta">
                      Minterms: <code>{{ formatMinterms(logic.minterms) }}</code>
                    </p>
                  </article>
                </section>

                <section class="fsm-side-panel__expression-group">
                  <header class="fsm-side-panel__expression-header">
                    <h4>Output Logic</h4>
                    <span>{{ result.outputLogic.length }} equations</span>
                  </header>
                  <article
                    v-for="logic in result.outputLogic"
                    :key="logic.signalName"
                    class="fsm-side-panel__expression-card"
                  >
                    <p
                      class="fsm-side-panel__expression"
                      v-html="formatEquationHtml(logic.equation)"
                    />
                    <p class="fsm-side-panel__expression-meta">
                      Minterms: <code>{{ formatMinterms(logic.minterms) }}</code>
                    </p>
                  </article>
                </section>

                <section class="fsm-side-panel__expression-group">
                  <header class="fsm-side-panel__expression-header">
                    <h4>D Flip-Flop Inputs</h4>
                    <span>{{ result.dInputLogic.length }} equations</span>
                  </header>
                  <article
                    v-for="logic in result.dInputLogic"
                    :key="logic.signalName"
                    class="fsm-side-panel__expression-card"
                  >
                    <p
                      class="fsm-side-panel__expression"
                      v-html="formatEquationHtml(logic.equation)"
                    />
                    <p class="fsm-side-panel__expression-meta">
                      Driven from minimized next-state logic.
                    </p>
                  </article>
                </section>
              </div>
            </template>

            <template v-else-if="tab.key === 'preview'">
              <div class="fsm-side-panel__section-head">
                <h3>Circuit Preview</h3>
                <p>Compact gate-level arrangement before placing the synthesized circuit.</p>
              </div>

              <div class="fsm-side-panel__preview-shell">
                <svg
                  class="fsm-side-panel__preview"
                  :viewBox="`0 0 ${preview.width} ${preview.height}`"
                  role="img"
                  aria-label="Compact circuit preview"
                >
                  <rect
                    x="0"
                    y="0"
                    :width="preview.width"
                    :height="preview.height"
                    rx="18"
                    class="fsm-side-panel__preview-bg"
                  />

                  <text
                    v-for="label in preview.labels"
                    :key="label.id"
                    :x="label.x"
                    :y="label.y"
                    class="fsm-side-panel__preview-label"
                  >
                    {{ label.text }}
                  </text>

                  <path
                    v-for="wire in preview.wires"
                    :key="wire.id"
                    :d="wire.path"
                    class="fsm-side-panel__preview-wire"
                    :class="`is-${wire.kind}`"
                  />

                  <g
                    v-for="node in preview.nodes"
                    :key="node.id"
                    :transform="`translate(${node.x} ${node.y})`"
                  >
                    <rect
                      :width="node.width"
                      :height="node.height"
                      :rx="node.radius"
                      class="fsm-side-panel__preview-node"
                      :class="`is-${node.kind}`"
                    />
                    <text
                      :x="node.width / 2"
                      :y="node.height / 2 - (node.subtitle ? 6 : 0)"
                      class="fsm-side-panel__preview-node-title"
                      text-anchor="middle"
                    >
                      {{ node.label }}
                    </text>
                    <text
                      v-if="node.subtitle"
                      :x="node.width / 2"
                      :y="node.height / 2 + 12"
                      class="fsm-side-panel__preview-node-subtitle"
                      text-anchor="middle"
                    >
                      {{ node.subtitle }}
                    </text>
                  </g>
                </svg>
              </div>
            </template>
          </template>
        </section>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { MooreSynthesisResult } from "../synthesis/mooreSynthesizer";

type FSMSidePanelTabKey = "encoding" | "transition" | "expressions" | "preview";

interface FSMSidePanelTabConfig {
  key: FSMSidePanelTabKey;
  title: string;
  ariaLabel?: string;
  badge?: number | string;
}

interface PreviewNode {
  id: string;
  kind: "source" | "logic" | "dff" | "output";
  label: string;
  subtitle?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

interface PreviewWire {
  id: string;
  kind: "state" | "input" | "logic" | "output";
  path: string;
}

interface PreviewLabel {
  id: string;
  text: string;
  x: number;
  y: number;
}

interface CircuitPreviewLayout {
  width: number;
  height: number;
  nodes: PreviewNode[];
  wires: PreviewWire[];
  labels: PreviewLabel[];
}

const DEFAULT_TABS: FSMSidePanelTabConfig[] = [
  {
    key: "encoding",
    title: "Encoding Table",
    ariaLabel: "Open state encoding table",
  },
  {
    key: "transition",
    title: "Transition Table",
    ariaLabel: "Open transition truth table",
  },
  {
    key: "expressions",
    title: "Boolean Expressions",
    ariaLabel: "Open minimized Boolean expressions",
  },
  {
    key: "preview",
    title: "Circuit Preview",
    ariaLabel: "Open compact circuit preview",
  },
];

let sidePanelInstanceCounter = 0;

function createSidePanelInstanceId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `fsm-side-panel-${crypto.randomUUID()}`;
  }

  sidePanelInstanceCounter += 1;
  return `fsm-side-panel-${Date.now().toString(36)}-${sidePanelInstanceCounter.toString(36)}`;
}

const props = withDefaults(
  defineProps<{
    result: MooreSynthesisResult | null;
    tabs?: FSMSidePanelTabConfig[];
    activeTab?: FSMSidePanelTabKey | null;
    collapsed?: boolean;
    width?: number | string;
  }>(),
  {
    activeTab: null,
    collapsed: false,
    width: 392,
  },
);

const emit = defineEmits<{
  (event: "update:activeTab", value: FSMSidePanelTabKey): void;
  (event: "update:collapsed", value: boolean): void;
}>();

const instanceId = createSidePanelInstanceId();

const tabBadgeMap = computed<Record<FSMSidePanelTabKey, number | string>>(() => ({
  encoding: props.result?.encodingTable.length ?? 0,
  transition: props.result?.transitionTable.length ?? 0,
  expressions:
    (props.result?.nextStateLogic.length ?? 0) +
    (props.result?.outputLogic.length ?? 0) +
    (props.result?.dInputLogic.length ?? 0),
  preview: props.result ? "SVG" : "Empty",
}));

const resolvedTabs = computed<FSMSidePanelTabConfig[]>(() =>
  (props.tabs?.length ? props.tabs : DEFAULT_TABS).map((tab) => ({
    ...tab,
    badge: tab.badge ?? tabBadgeMap.value[tab.key],
  })),
);

const localCollapsed = ref(props.collapsed);
const localActiveTab = ref<FSMSidePanelTabKey>(
  sanitizeTabKey(props.activeTab, resolvedTabs.value) ?? resolvedTabs.value[0]?.key ?? "encoding",
);

watch(
  () => props.collapsed,
  (collapsed) => {
    localCollapsed.value = collapsed;
  },
);

watch(
  () => props.activeTab,
  (activeTab) => {
    const nextTab =
      sanitizeTabKey(activeTab, resolvedTabs.value) ?? resolvedTabs.value[0]?.key ?? "encoding";
    localActiveTab.value = nextTab;
  },
);

watch(
  resolvedTabs,
  (tabs) => {
    if (!tabs.some((tab) => tab.key === localActiveTab.value)) {
      localActiveTab.value = tabs[0]?.key ?? "encoding";
      emit("update:activeTab", localActiveTab.value);
    }
  },
  { deep: true },
);

const panelStyle = computed(() => ({
  width: localCollapsed.value ? "4.25rem" : normalizeWidth(props.width),
}));

const panelTitle = computed(() => (props.result ? "Moore Machine" : "Awaiting Synthesis"));

const panelSubtitle = computed(() => {
  if (!props.result) {
    return "Run synthesis to populate the encoding table, truth tables, and circuit preview.";
  }

  return `${props.result.alphabet.length} input symbol${props.result.alphabet.length === 1 ? "" : "s"} detected: {${props.result.alphabet.join(", ")}}`;
});

const preview = computed(() => buildCircuitPreview(props.result));

function sanitizeTabKey(
  candidate: FSMSidePanelTabKey | null | undefined,
  tabs: FSMSidePanelTabConfig[],
) {
  if (!candidate) {
    return null;
  }

  return tabs.some((tab) => tab.key === candidate) ? candidate : null;
}

function normalizeWidth(width: number | string) {
  return typeof width === "number" ? `${width}px` : width;
}

function setCollapsed(collapsed: boolean) {
  localCollapsed.value = collapsed;
  emit("update:collapsed", collapsed);
}

function setActiveTab(tabKey: FSMSidePanelTabKey) {
  localActiveTab.value = tabKey;
  emit("update:activeTab", tabKey);
}

function getTabId(tabKey: FSMSidePanelTabKey) {
  return `${instanceId}-tab-${tabKey}`;
}

function getPanelId(tabKey: FSMSidePanelTabKey) {
  return `${instanceId}-panel-${tabKey}`;
}

function formatBinaryCode(code: string) {
  return code === "" ? "0-bit" : code;
}

function formatBitArray(bits: number[]) {
  return bits.length === 0 ? "0-bit" : bits.join("");
}

function formatMinterms(minterms: number[]) {
  return minterms.length === 0 ? "none" : minterms.join(", ");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatEquationHtml(equation: string) {
  return escapeHtml(equation)
    .replace(/([A-Za-z]+)(\d+)/g, "$1<sub>$2</sub>")
    .replace(/&#39;/g, "<sup>'</sup>");
}

function buildCircuitPreview(result: MooreSynthesisResult | null): CircuitPreviewLayout {
  if (!result) {
    return {
      width: 420,
      height: 220,
      nodes: [],
      wires: [],
      labels: [
        {
          id: "empty-preview",
          text: "No synthesized circuit to preview yet.",
          x: 110,
          y: 110,
        },
      ],
    };
  }

  const width = 430;
  const rowHeight = 50;
  const topSources = [...result.signals.state, ...result.signals.input];
  const topRows = Math.max(topSources.length, result.dInputLogic.length, result.stateBitCount, 1);
  const topStartY = 58;
  const topHeight = topRows * rowHeight;
  const bottomStartY = topStartY + topHeight + 78;
  const bottomRows = Math.max(
    result.signals.state.length,
    result.outputLogic.length,
    result.signals.output.length,
    1,
  );
  const bottomHeight = bottomRows * rowHeight;
  const height = bottomStartY + bottomHeight + 36;
  const nodes: PreviewNode[] = [];
  const wires: PreviewWire[] = [];
  const labels: PreviewLabel[] = [
    {
      id: "next-state-label",
      text: "Next-State Logic",
      x: 22,
      y: topStartY - 20,
    },
    {
      id: "output-label",
      text: "Output Logic",
      x: 22,
      y: bottomStartY - 20,
    },
  ];

  const topSourceNodes = topSources.map((signal, index) => {
    const isStateSignal = result.signals.state.includes(signal);

    return {
      id: `top-source-${signal}`,
      kind: "source" as const,
      label: signal,
      subtitle: isStateSignal ? "state" : "input",
      x: 20,
      y: topStartY + index * rowHeight,
      width: 74,
      height: 30,
      radius: 15,
    };
  });

  const nextStateNodes = result.dInputLogic.map((logic, index) => ({
    id: `logic-${logic.signalName}`,
    kind: "logic" as const,
    label: logic.signalName,
    subtitle: logic.expression,
    x: 148,
    y: topStartY + index * rowHeight - 4,
    width: 106,
    height: 38,
    radius: 12,
  }));

  const dffNodes = Array.from({ length: Math.max(result.stateBitCount, 1) }, (_, index) => ({
    id: `dff-${index}`,
    kind: "dff" as const,
    label: result.stateBitCount > 0 ? `DFF ${index}` : "No FF",
    subtitle:
      result.stateBitCount > 0
        ? `${result.signals.state[index]} / ${result.signals.dInput[index]}`
        : "single encoded state",
    x: 300,
    y: topStartY + index * rowHeight - 4,
    width: 96,
    height: 38,
    radius: 12,
  }));

  const bottomSourceNodes = result.signals.state.map((signal, index) => ({
    id: `bottom-source-${signal}`,
    kind: "source" as const,
    label: signal,
    subtitle: "state",
    x: 20,
    y: bottomStartY + index * rowHeight,
    width: 74,
    height: 30,
    radius: 15,
  }));

  const outputLogicNodes = result.outputLogic.map((logic, index) => ({
    id: `output-logic-${logic.signalName}`,
    kind: "logic" as const,
    label: logic.signalName,
    subtitle: logic.expression,
    x: 148,
    y: bottomStartY + index * rowHeight - 4,
    width: 106,
    height: 38,
    radius: 12,
  }));

  const outputNodes = result.signals.output.map((signal, index) => ({
    id: `output-${signal}`,
    kind: "output" as const,
    label: signal,
    subtitle: "output",
    x: 320,
    y: bottomStartY + index * rowHeight,
    width: 76,
    height: 30,
    radius: 15,
  }));

  nodes.push(
    ...topSourceNodes,
    ...nextStateNodes,
    ...dffNodes,
    ...bottomSourceNodes,
    ...outputLogicNodes,
    ...outputNodes,
  );

  for (const logic of result.dInputLogic) {
    const logicNode = nextStateNodes.find((node) => node.label === logic.signalName);

    if (!logicNode) {
      continue;
    }

    for (const dependency of extractSignalDependencies(logic.expression, topSources)) {
      const sourceNode = topSourceNodes.find((node) => node.label === dependency);

      if (!sourceNode) {
        continue;
      }

      wires.push({
        id: `wire-${sourceNode.id}-${logicNode.id}`,
        kind: result.signals.state.includes(dependency) ? "state" : "input",
        path: createPreviewWirePath(
          sourceNode.x + sourceNode.width,
          sourceNode.y + sourceNode.height / 2,
          logicNode.x,
          logicNode.y + logicNode.height / 2,
          logicNode.x - 18,
        ),
      });
    }

    const dffNode = dffNodes.find((node) => node.subtitle?.includes(logic.signalName) ?? false);

    if (dffNode) {
      wires.push({
        id: `wire-${logicNode.id}-${dffNode.id}`,
        kind: "logic",
        path: createPreviewWirePath(
          logicNode.x + logicNode.width,
          logicNode.y + logicNode.height / 2,
          dffNode.x,
          dffNode.y + dffNode.height / 2,
          logicNode.x + logicNode.width + 16,
        ),
      });
    }
  }

  for (const logic of result.outputLogic) {
    const logicNode = outputLogicNodes.find((node) => node.label === logic.signalName);

    if (!logicNode) {
      continue;
    }

    for (const dependency of extractSignalDependencies(logic.expression, result.signals.state)) {
      const sourceNode = bottomSourceNodes.find((node) => node.label === dependency);

      if (!sourceNode) {
        continue;
      }

      wires.push({
        id: `wire-${sourceNode.id}-${logicNode.id}`,
        kind: "state",
        path: createPreviewWirePath(
          sourceNode.x + sourceNode.width,
          sourceNode.y + sourceNode.height / 2,
          logicNode.x,
          logicNode.y + logicNode.height / 2,
          logicNode.x - 18,
        ),
      });
    }

    const outputNode = outputNodes.find((node) => node.label === logic.signalName);

    if (outputNode) {
      wires.push({
        id: `wire-${logicNode.id}-${outputNode.id}`,
        kind: "output",
        path: createPreviewWirePath(
          logicNode.x + logicNode.width,
          logicNode.y + logicNode.height / 2,
          outputNode.x,
          outputNode.y + outputNode.height / 2,
          logicNode.x + logicNode.width + 16,
        ),
      });
    }
  }

  return {
    width,
    height,
    nodes,
    wires,
    labels,
  };
}

function extractSignalDependencies(expression: string, signals: string[]) {
  return signals.filter((signal) =>
    new RegExp(`(^|[^A-Za-z0-9_])${escapeRegExp(signal)}('?)([^A-Za-z0-9_]|$)`).test(expression),
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createPreviewWirePath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  bendX: number,
) {
  return `M ${startX} ${startY} H ${bendX} V ${endY} H ${endX}`;
}
</script>

<style scoped>
.fsm-side-panel {
  --fsm-side-bg: var(--bg-tabs, rgba(47, 47, 47, 0.94));
  --fsm-side-bg-strong: var(--bg-navbar, #454545);
  --fsm-side-border: var(--br-primary, rgba(255, 255, 255, 0.14));
  --fsm-side-text: var(--text-panel, #f8fafc);
  --fsm-side-muted: rgba(226, 232, 240, 0.72);
  --fsm-side-chip: rgba(255, 255, 255, 0.08);
  --fsm-side-surface: rgba(255, 255, 255, 0.05);
  --fsm-side-surface-strong: rgba(255, 255, 255, 0.08);
  --fsm-side-selection: #3b82f6;
  --fsm-side-success: #10b981;
  --fsm-side-danger: #ef4444;
  --fsm-side-warning: #f59e0b;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  border-left: 1px solid var(--fsm-side-border);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.03), transparent 22%), var(--fsm-side-bg);
  color: var(--fsm-side-text);
  backdrop-filter: blur(10px);
  overflow: hidden;
  transition: width 0.2s ease;
}

.fsm-side-panel.is-collapsed {
  align-items: stretch;
  justify-content: center;
}

.fsm-side-panel__collapsed-toggle {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--fsm-side-text);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  writing-mode: vertical-rl;
  text-orientation: mixed;
}

.fsm-side-panel__collapsed-toggle svg {
  width: 1rem;
  height: 1rem;
}

.fsm-side-panel__collapsed-toggle:hover,
.fsm-side-panel__collapsed-toggle:focus-visible {
  background: rgba(59, 130, 246, 0.14);
  outline: none;
}

.fsm-side-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.9rem;
  padding: 1rem 1rem 0.85rem;
  border-bottom: 1px solid var(--fsm-side-border);
  background: rgba(255, 255, 255, 0.03);
}

.fsm-side-panel__header-copy {
  display: grid;
  gap: 0.18rem;
  min-width: 0;
}

.fsm-side-panel__eyebrow {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--fsm-side-muted);
}

.fsm-side-panel__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  line-height: 1.2;
}

.fsm-side-panel__subtitle {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--fsm-side-muted);
}

.fsm-side-panel__header-actions {
  display: flex;
  align-items: center;
}

.fsm-side-panel__collapse-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.06);
  color: var(--fsm-side-text);
}

.fsm-side-panel__collapse-button:hover,
.fsm-side-panel__collapse-button:focus-visible {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(96, 165, 250, 0.54);
  outline: none;
}

.fsm-side-panel__collapse-button svg {
  width: 1rem;
  height: 1rem;
}

.fsm-side-panel__summary-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding: 0.8rem 1rem 0;
}

.fsm-side-panel__summary-chip,
.fsm-side-panel__status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.28rem 0.58rem;
  border-radius: 999px;
  background: var(--fsm-side-chip);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1;
}

.fsm-side-panel__status-badge--initial {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(59, 130, 246, 0.3);
}

.fsm-side-panel__status-badge--final {
  background: rgba(16, 185, 129, 0.16);
  border-color: rgba(16, 185, 129, 0.28);
}

.fsm-side-panel__tabs {
  display: flex;
  gap: 0.4rem;
  padding: 0.9rem 1rem 0.85rem;
  overflow-x: auto;
  border-bottom: 1px solid var(--fsm-side-border);
}

.fsm-side-panel__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex: 0 0 auto;
  min-height: 2.2rem;
  padding: 0.45rem 0.78rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  color: var(--fsm-side-text);
  font-size: 0.76rem;
  font-weight: 800;
  white-space: nowrap;
}

.fsm-side-panel__tab:hover,
.fsm-side-panel__tab:focus-visible {
  background: rgba(59, 130, 246, 0.14);
  border-color: rgba(96, 165, 250, 0.32);
  outline: none;
}

.fsm-side-panel__tab.is-active {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(96, 165, 250, 0.54);
  box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.22);
}

.fsm-side-panel__tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.36rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 0.68rem;
}

.fsm-side-panel__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 1rem;
}

.fsm-side-panel__tabpanel {
  display: none;
}

.fsm-side-panel__tabpanel.is-active {
  display: block;
}

.fsm-side-panel__empty-state {
  display: grid;
  gap: 0.45rem;
  padding: 1rem;
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.05);
  border: 1px dashed rgba(255, 255, 255, 0.14);
}

.fsm-side-panel__empty-title {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 800;
}

.fsm-side-panel__empty-copy {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.6;
  color: var(--fsm-side-muted);
}

.fsm-side-panel__section-head {
  display: grid;
  gap: 0.2rem;
  margin-bottom: 0.75rem;
}

.fsm-side-panel__section-head--secondary {
  margin-top: 1rem;
}

.fsm-side-panel__section-head h3,
.fsm-side-panel__expression-header h4 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 800;
}

.fsm-side-panel__section-head p,
.fsm-side-panel__expression-meta,
.fsm-side-panel__expression-header span {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--fsm-side-muted);
}

.fsm-side-panel__table-shell,
.fsm-side-panel__expression-group,
.fsm-side-panel__preview-shell {
  border-radius: 1rem;
  background: var(--fsm-side-surface);
  border: 1px solid rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.fsm-side-panel__table-shell {
  overflow-x: auto;
}

.fsm-side-panel__table {
  width: 100%;
  border-collapse: collapse;
  min-width: 100%;
}

.fsm-side-panel__table thead {
  background: rgba(255, 255, 255, 0.06);
}

.fsm-side-panel__table th,
.fsm-side-panel__table td {
  padding: 0.7rem 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  text-align: left;
  vertical-align: top;
  font-size: 0.76rem;
}

.fsm-side-panel__table th {
  font-weight: 800;
  color: var(--fsm-side-text);
}

.fsm-side-panel__table td {
  color: var(--fsm-side-muted);
}

.fsm-side-panel__table tbody tr:last-child td {
  border-bottom: 0;
}

.fsm-side-panel__table code,
.fsm-side-panel__expression-meta code {
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 0.74rem;
  color: #dbeafe;
}

.fsm-side-panel__cell-stack {
  display: grid;
  gap: 0.15rem;
}

.fsm-side-panel__cell-stack strong {
  color: var(--fsm-side-text);
  font-size: 0.78rem;
}

.fsm-side-panel__inline-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.fsm-side-panel__expression-groups {
  display: grid;
  gap: 0.8rem;
}

.fsm-side-panel__expression-group {
  padding: 0.85rem;
}

.fsm-side-panel__expression-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem;
  margin-bottom: 0.75rem;
}

.fsm-side-panel__expression-card {
  display: grid;
  gap: 0.32rem;
  padding: 0.72rem 0.78rem;
  border-radius: 0.8rem;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.fsm-side-panel__expression-card + .fsm-side-panel__expression-card {
  margin-top: 0.55rem;
}

.fsm-side-panel__expression {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.55;
  color: var(--fsm-side-text);
  overflow-wrap: anywhere;
}

.fsm-side-panel__expression :deep(sub) {
  font-size: 0.7em;
  line-height: 0;
  vertical-align: sub;
}

.fsm-side-panel__expression :deep(sup) {
  font-size: 0.7em;
  line-height: 0;
  vertical-align: super;
}

.fsm-side-panel__preview-shell {
  padding: 0.75rem;
}

.fsm-side-panel__preview {
  display: block;
  width: 100%;
  height: auto;
}

.fsm-side-panel__preview-bg {
  fill: rgba(15, 23, 42, 0.22);
  stroke: rgba(255, 255, 255, 0.08);
}

.fsm-side-panel__preview-label {
  fill: var(--fsm-side-text);
  font-size: 12px;
  font-weight: 800;
}

.fsm-side-panel__preview-wire {
  fill: none;
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.fsm-side-panel__preview-wire.is-state {
  stroke: rgba(96, 165, 250, 0.88);
}

.fsm-side-panel__preview-wire.is-input {
  stroke: rgba(245, 158, 11, 0.88);
}

.fsm-side-panel__preview-wire.is-logic {
  stroke: rgba(16, 185, 129, 0.88);
}

.fsm-side-panel__preview-wire.is-output {
  stroke: rgba(239, 68, 68, 0.88);
}

.fsm-side-panel__preview-node {
  stroke-width: 1.3;
}

.fsm-side-panel__preview-node.is-source {
  fill: rgba(245, 158, 11, 0.14);
  stroke: rgba(245, 158, 11, 0.48);
}

.fsm-side-panel__preview-node.is-logic {
  fill: rgba(59, 130, 246, 0.14);
  stroke: rgba(96, 165, 250, 0.52);
}

.fsm-side-panel__preview-node.is-dff {
  fill: rgba(16, 185, 129, 0.14);
  stroke: rgba(16, 185, 129, 0.5);
}

.fsm-side-panel__preview-node.is-output {
  fill: rgba(239, 68, 68, 0.14);
  stroke: rgba(239, 68, 68, 0.48);
}

.fsm-side-panel__preview-node-title,
.fsm-side-panel__preview-node-subtitle {
  fill: var(--fsm-side-text);
  font-family: inherit;
  pointer-events: none;
}

.fsm-side-panel__preview-node-title {
  font-size: 11px;
  font-weight: 800;
}

.fsm-side-panel__preview-node-subtitle {
  font-size: 8px;
  fill: rgba(226, 232, 240, 0.84);
}

@media (max-width: 1024px) {
  .fsm-side-panel:not(.is-collapsed) {
    width: min(100%, 24rem) !important;
  }
}
</style>
