import { findDimensions } from "../../simulator/src/canvasApi";
import { scheduleBackup } from "../../simulator/src/data/backupCircuit";
import { update } from "../../simulator/src/engine";
import Input from "../../simulator/src/modules/Input";
import Output from "../../simulator/src/modules/Output";
import AndGate from "../../simulator/src/modules/AndGate";
import OrGate from "../../simulator/src/modules/OrGate";
import NotGate from "../../simulator/src/modules/NotGate";
import ConstantVal from "../../simulator/src/modules/ConstantVal";
import DflipFlop from "../../simulator/src/sequential/DflipFlop";
import Node from "../../simulator/src/node";
import { simulationArea } from "../../simulator/src/simulationArea";
import { showMessage } from "../../simulator/src/utils";

import type { MooreBooleanFunction, MooreSynthesisResult } from "./mooreSynthesizer";

interface SimulatorScope {
  id: string | number;
  name: string;
  root: any;
  wires: any[];
  allNodes: any[];
  timeStamp: number;
  centerFocus: (zoomIn?: boolean) => void;
}

interface OrthogonalConnection {
  source: any;
  target: any;
  intermediateNodes: any[];
}

interface SignalSource {
  signal: string;
  positive: any;
  negative?: any;
  positiveElement?: any;
  negativeElement?: any;
}

interface LogicGroupLayout {
  signalName: string;
  rootY: number;
  startY: number;
  endY: number;
  termYs: number[];
}

export interface CircuitBuilderCounts {
  inputs: number;
  outputs: number;
  flipFlops: number;
  gates: number;
  constants: number;
  intermediateNodes: number;
  wires: number;
}

export interface CircuitBuilderLayout {
  origin: {
    x: number;
    y: number;
  };
  columns: {
    sourceX: number;
    inverterX: number;
    nextStateTermX: number;
    nextStateRootX: number;
    flipFlopX: number;
    outputLogicTermX: number;
    outputLogicRootX: number;
    outputX: number;
  };
  nextState: LogicGroupLayout[];
  outputs: LogicGroupLayout[];
}

export interface CircuitBuildArtifacts {
  scope: SimulatorScope;
  layout: CircuitBuilderLayout;
  inputs: any[];
  outputs: any[];
  flipFlops: any[];
  gates: any[];
  constants: any[];
  intermediateNodes: any[];
  connections: OrthogonalConnection[];
  signalSources: {
    inputs: Record<string, SignalSource>;
    states: Record<string, SignalSource>;
  };
  counts: CircuitBuilderCounts;
}

export interface CircuitBuilderOptions {
  scope?: SimulatorScope;
  originX?: number;
  originY?: number;
  centerOnBuild?: boolean;
  announce?: boolean;
}

const GRID_SIZE = 10;
const DEFAULT_ORIGIN_X = 180;
const DEFAULT_ORIGIN_Y = 180;
const BLOCK_GAP_X = 260;
const SOURCE_ROW_GAP = 40;
const SECTION_GAP_Y = 140;
const LOGIC_GROUP_MIN_HEIGHT = 110;
const LOGIC_TERM_GAP = 54;

function snapToGrid(value: number) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

function getActiveScope(providedScope?: SimulatorScope) {
  if (providedScope) {
    return providedScope;
  }

  const globalState = globalThis as typeof globalThis & {
    globalScope?: SimulatorScope;
  };

  if (!globalState.globalScope) {
    throw new Error("Circuit builder: no active CircuitVerse scope is available.");
  }

  return globalState.globalScope;
}

function createDefaultOrigin(scope: SimulatorScope) {
  if (scope.allNodes.length === 0) {
    return {
      x: DEFAULT_ORIGIN_X,
      y: DEFAULT_ORIGIN_Y,
    };
  }

  findDimensions(scope);

  return {
    x: snapToGrid((simulationArea.maxWidth || 0) + BLOCK_GAP_X),
    y: snapToGrid(Math.max((simulationArea.minHeight || 0) + 120, DEFAULT_ORIGIN_Y)),
  };
}

function createLogicLayouts(logics: MooreBooleanFunction[], startY: number) {
  const layouts: LogicGroupLayout[] = [];
  let currentY = snapToGrid(startY);

  for (const logic of logics) {
    const termCount = Math.max(logic.result.selectedImplicants.length, 1);
    const groupHeight = Math.max(
      LOGIC_GROUP_MIN_HEIGHT,
      termCount * LOGIC_TERM_GAP + 24,
    );
    const rootY = snapToGrid(currentY + groupHeight / 2);
    const firstTermY = rootY - ((termCount - 1) * LOGIC_TERM_GAP) / 2;
    const termYs = Array.from({ length: termCount }, (_, index) =>
      snapToGrid(firstTermY + index * LOGIC_TERM_GAP),
    );

    layouts.push({
      signalName: logic.signalName,
      rootY,
      startY: currentY,
      endY: currentY + groupHeight,
      termYs,
    });

    currentY = snapToGrid(currentY + groupHeight + 32);
  }

  return layouts;
}

function createLayout(result: MooreSynthesisResult, scope: SimulatorScope, options: CircuitBuilderOptions) {
  const defaultOrigin = createDefaultOrigin(scope);
  const origin = {
    x: snapToGrid(options.originX ?? defaultOrigin.x),
    y: snapToGrid(options.originY ?? defaultOrigin.y),
  };
  const sourceRowCount = result.inputBitCount + (result.stateBitCount > 0 ? 2 : 0) + 2;
  const nextStateStartY = origin.y + Math.max(sourceRowCount * SOURCE_ROW_GAP + 40, 200);
  const nextStateLayouts = createLogicLayouts(result.nextStateLogic, nextStateStartY);
  const nextStateBottom =
    nextStateLayouts[nextStateLayouts.length - 1]?.endY ?? nextStateStartY;
  const outputStartY = nextStateBottom + SECTION_GAP_Y;
  const outputLayouts = createLogicLayouts(result.outputLogic, outputStartY);

  return {
    origin,
    columns: {
      sourceX: origin.x,
      inverterX: origin.x + 90,
      nextStateTermX: origin.x + 250,
      nextStateRootX: origin.x + 420,
      flipFlopX: origin.x + 580,
      outputLogicTermX: origin.x + 250,
      outputLogicRootX: origin.x + 420,
      outputX: origin.x + 740,
    },
    nextState: nextStateLayouts,
    outputs: outputLayouts,
  };
}

function collectBuildRequirements(result: MooreSynthesisResult) {
  const negativeInputSignals = new Set<string>();
  let needsConstantZero = false;
  let needsConstantOne = false;

  const allLogics = [...result.nextStateLogic, ...result.outputLogic];

  for (const logic of allLogics) {
    if (logic.result.constantValue === 0) {
      needsConstantZero = true;
      continue;
    }

    if (logic.result.constantValue === 1) {
      needsConstantOne = true;
      continue;
    }

    for (const implicant of logic.result.selectedImplicants) {
      if (/^-+$/u.test(implicant.pattern)) {
        needsConstantOne = true;
      }

      implicant.pattern.split("").forEach((bit, index) => {
        if (bit !== "0") {
          return;
        }

        const variableName = logic.result.variableNames[index];

        if (result.signals.input.includes(variableName)) {
          negativeInputSignals.add(variableName);
        }
      });
    }
  }

  const initialEncoding = result.encodingTable.find((row) => row.isInitial);

  if (initialEncoding?.bits.some((bit) => bit === 1)) {
    needsConstantOne = true;
  }

  return {
    negativeInputSignals,
    needsConstantZero,
    needsConstantOne,
  };
}

function createOrthogonalConnection(
  scope: SimulatorScope,
  source: any,
  target: any,
  laneOffset: number,
) {
  const sourceX = snapToGrid(source.absX());
  const sourceY = snapToGrid(source.absY());
  const targetX = snapToGrid(target.absX());
  const targetY = snapToGrid(target.absY());

  if (sourceX === targetX || sourceY === targetY) {
    source.connect(target);
    return {
      source,
      target,
      intermediateNodes: [],
    };
  }

  const offset = 30 + laneOffset * 12;
  let bendX =
    sourceX <= targetX
      ? Math.min(targetX - GRID_SIZE, sourceX + offset)
      : Math.max(targetX + GRID_SIZE, sourceX - offset);

  bendX = snapToGrid(bendX);

  if (bendX === sourceX || bendX === targetX) {
    bendX = snapToGrid((sourceX + targetX) / 2);
  }

  const firstBend = new Node(bendX, sourceY, 2, scope.root);
  const secondBend = new Node(bendX, targetY, 2, scope.root);

  source.connect(firstBend);
  firstBend.connect(secondBend);
  secondBend.connect(target);

  return {
    source,
    target,
    intermediateNodes: [firstBend, secondBend],
  };
}

function nextFanoutIndex(fanoutRegistry: WeakMap<object, number>, source: any) {
  const currentCount = fanoutRegistry.get(source) ?? 0;
  fanoutRegistry.set(source, currentCount + 1);
  return currentCount;
}

function createInputElement(
  scope: SimulatorScope,
  x: number,
  y: number,
  label: string,
) {
  const element = new Input(x, y, scope as any, "DOWN", 1) as any;
  element.setLabel(label);
  element.newLabelDirection("UP");
  return element;
}

function createOutputElement(
  scope: SimulatorScope,
  x: number,
  y: number,
  label: string,
) {
  const element = new Output(x, y, scope as any, "LEFT", 1) as any;
  element.setLabel(label);
  element.newLabelDirection("RIGHT");
  return element;
}

function createConstantElement(
  scope: SimulatorScope,
  x: number,
  y: number,
  bit: "0" | "1",
) {
  const element = new ConstantVal(x, y, scope as any, "DOWN", 1, bit) as any;
  element.setLabel(`CONST_${bit}`);
  element.newLabelDirection("UP");
  return element;
}

function createInputInverter(
  scope: SimulatorScope,
  x: number,
  y: number,
  signal: string,
) {
  const inverter = new NotGate(x, y, scope as any, "RIGHT", 1) as any;
  inverter.setLabel(`${signal}'`);
  inverter.newLabelDirection("UP");
  return inverter;
}

function createFlipFlop(
  scope: SimulatorScope,
  x: number,
  y: number,
  label: string,
) {
  const element = new DflipFlop(x, y, scope as any, "RIGHT", 1) as any;
  element.setLabel(label);
  element.newLabelDirection("RIGHT");
  return element;
}

function createAndGate(
  scope: SimulatorScope,
  x: number,
  y: number,
  inputCount: number,
  label: string,
) {
  const element = new AndGate(x, y, scope as any, "RIGHT", inputCount, 1) as any;
  element.setLabel(label);
  element.newLabelDirection("UP");
  return element;
}

function createOrGate(
  scope: SimulatorScope,
  x: number,
  y: number,
  inputCount: number,
  label: string,
) {
  const element = new (OrGate as any)(x, y, scope as any, "RIGHT", inputCount, 1) as any;
  element.setLabel(label);
  element.newLabelDirection("UP");
  return element;
}

function createDirectTermNode(scope: SimulatorScope, x: number, y: number) {
  return new Node(x, y, 2, scope.root);
}

function getSignalSource(
  signalLookup: Record<string, SignalSource>,
  signalName: string,
  complemented: boolean,
) {
  const source = signalLookup[signalName];

  if (!source) {
    throw new Error(`Circuit builder: signal "${signalName}" is not available for placement.`);
  }

  if (complemented) {
    if (!source.negative) {
      throw new Error(
        `Circuit builder: complemented source for "${signalName}" is not available.`,
      );
    }

    return source.negative;
  }

  return source.positive;
}

function buildLogicFunction(
  scope: SimulatorScope,
  logic: MooreBooleanFunction,
  layout: LogicGroupLayout,
  rootX: number,
  termX: number,
  signalLookup: Record<string, SignalSource>,
  sinkNode: any,
  fanoutRegistry: WeakMap<object, number>,
) {
  const gates: any[] = [];
  const intermediateNodes: any[] = [];
  const connections: OrthogonalConnection[] = [];
  const selectedImplicants = logic.result.selectedImplicants;
  let functionSourceNode: any;

  if (logic.result.constantValue === 0) {
    functionSourceNode = getSignalSource(signalLookup, "CONST_0", false);
  } else if (logic.result.constantValue === 1) {
    functionSourceNode = getSignalSource(signalLookup, "CONST_1", false);
  } else if (selectedImplicants.length === 0) {
    functionSourceNode = getSignalSource(signalLookup, "CONST_0", false);
  } else if (selectedImplicants.length === 1) {
    const termArtifacts = buildImplicantTerm(
      scope,
      logic,
      selectedImplicants[0].pattern,
      0,
      termX,
      layout.termYs[0] ?? layout.rootY,
      signalLookup,
      fanoutRegistry,
      false,
    );

    gates.push(...termArtifacts.gates);
    intermediateNodes.push(...termArtifacts.intermediateNodes);
    connections.push(...termArtifacts.connections);
    functionSourceNode = termArtifacts.outputNode;

    if (termArtifacts.outputElement) {
      termArtifacts.outputElement.setLabel(logic.signalName);
      termArtifacts.outputElement.newLabelDirection("UP");
    }
  } else {
    const rootGate = createOrGate(scope, rootX, layout.rootY, selectedImplicants.length, logic.signalName);
    gates.push(rootGate);

    selectedImplicants.forEach((implicant, index) => {
      const termArtifacts = buildImplicantTerm(
        scope,
        logic,
        implicant.pattern,
        index,
        termX,
        layout.termYs[index] ?? layout.rootY,
        signalLookup,
        fanoutRegistry,
        true,
      );

      gates.push(...termArtifacts.gates);
      intermediateNodes.push(...termArtifacts.intermediateNodes);
      connections.push(...termArtifacts.connections);

      const laneOffset = nextFanoutIndex(fanoutRegistry, termArtifacts.outputNode);
      connections.push(
        createOrthogonalConnection(
          scope,
          termArtifacts.outputNode,
          rootGate.inp[index],
          laneOffset,
        ),
      );
    });

    functionSourceNode = rootGate.output1;
  }

  const sinkLaneOffset = nextFanoutIndex(fanoutRegistry, functionSourceNode);
  connections.push(
    createOrthogonalConnection(scope, functionSourceNode, sinkNode, sinkLaneOffset),
  );

  return {
    gates,
    intermediateNodes,
    connections,
  };
}

function buildImplicantTerm(
  scope: SimulatorScope,
  logic: MooreBooleanFunction,
  pattern: string,
  termIndex: number,
  termX: number,
  termY: number,
  signalLookup: Record<string, SignalSource>,
  fanoutRegistry: WeakMap<object, number>,
  forceExplicitLabel: boolean,
) {
  const gates: any[] = [];
  const intermediateNodes: any[] = [];
  const connections: OrthogonalConnection[] = [];

  if (/^-+$/u.test(pattern)) {
    return {
      gates,
      intermediateNodes,
      connections,
      outputNode: getSignalSource(signalLookup, "CONST_1", false),
      outputElement: null,
    };
  }

  const literals = pattern
    .split("")
    .map((bit, index) => ({
      bit,
      variableName: logic.result.variableNames[index],
    }))
    .filter((literal) => literal.bit !== "-");

  if (literals.length === 1) {
    const directSource = getSignalSource(
      signalLookup,
      literals[0].variableName,
      literals[0].bit === "0",
    );

    if (forceExplicitLabel) {
      const termNode = createDirectTermNode(scope, termX + 20, termY);
      const laneOffset = nextFanoutIndex(fanoutRegistry, directSource);
      connections.push(
        createOrthogonalConnection(scope, directSource, termNode, laneOffset),
      );
      intermediateNodes.push(termNode);

      return {
        gates,
        intermediateNodes,
        connections,
        outputNode: termNode,
        outputElement: null,
      };
    }

    return {
      gates,
      intermediateNodes,
      connections,
      outputNode: directSource,
      outputElement: null,
    };
  }

  const andGate = createAndGate(
    scope,
    termX,
    termY,
    literals.length,
    `${logic.signalName}_T${termIndex + 1}`,
  );
  gates.push(andGate);

  literals.forEach((literal, literalIndex) => {
    const sourceNode = getSignalSource(
      signalLookup,
      literal.variableName,
      literal.bit === "0",
    );
    const laneOffset = nextFanoutIndex(fanoutRegistry, sourceNode);
    connections.push(
      createOrthogonalConnection(scope, sourceNode, andGate.inp[literalIndex], laneOffset),
    );
  });

  return {
    gates,
    intermediateNodes,
    connections,
    outputNode: andGate.output1,
    outputElement: andGate,
  };
}

function createSignalLookup(
  inputSources: Record<string, SignalSource>,
  stateSources: Record<string, SignalSource>,
  constantSources: Record<string, SignalSource>,
) {
  return {
    ...inputSources,
    ...stateSources,
    ...constantSources,
  };
}

function getInitialStateBits(result: MooreSynthesisResult) {
  const initialEncoding = result.encodingTable.find((row) => row.isInitial);

  if (!initialEncoding) {
    throw new Error("Circuit builder: synthesized result is missing an initial state encoding.");
  }

  return initialEncoding.bits;
}

export function buildCircuitFromMooreSynthesis(
  result: MooreSynthesisResult,
  options: CircuitBuilderOptions = {},
): CircuitBuildArtifacts {
  const scope = getActiveScope(options.scope);
  const startWireCount = scope.wires.length;
  const layout = createLayout(result, scope, options);
  const requirements = collectBuildRequirements(result);
  const initialStateBits = getInitialStateBits(result);
  const fanoutRegistry = new WeakMap<object, number>();
  const inputs: any[] = [];
  const outputs: any[] = [];
  const flipFlops: any[] = [];
  const gates: any[] = [];
  const constants: any[] = [];
  const intermediateNodes: any[] = [];
  const connections: OrthogonalConnection[] = [];
  const inputSources: Record<string, SignalSource> = {};
  const stateSources: Record<string, SignalSource> = {};
  const constantSources: Record<string, SignalSource> = {};

  let sourceCursorY = layout.origin.y;

  if (result.stateBitCount > 0) {
    const clockInput = createInputElement(scope, layout.columns.sourceX, sourceCursorY, "CLK");
    inputs.push(clockInput);
    inputSources.CLK = {
      signal: "CLK",
      positive: clockInput.output1,
      positiveElement: clockInput,
    };
    sourceCursorY += SOURCE_ROW_GAP;

    const resetInput = createInputElement(scope, layout.columns.sourceX, sourceCursorY, "RESET");
    inputs.push(resetInput);
    inputSources.RESET = {
      signal: "RESET",
      positive: resetInput.output1,
      positiveElement: resetInput,
    };
    sourceCursorY += SOURCE_ROW_GAP + 20;
  }

  if (requirements.needsConstantOne) {
    const constantOne = createConstantElement(scope, layout.columns.sourceX, sourceCursorY, "1");
    constants.push(constantOne);
    constantSources.CONST_1 = {
      signal: "CONST_1",
      positive: constantOne.output1,
      positiveElement: constantOne,
    };
    sourceCursorY += SOURCE_ROW_GAP;
  }

  if (requirements.needsConstantZero) {
    const constantZero = createConstantElement(scope, layout.columns.sourceX, sourceCursorY, "0");
    constants.push(constantZero);
    constantSources.CONST_0 = {
      signal: "CONST_0",
      positive: constantZero.output1,
      positiveElement: constantZero,
    };
    sourceCursorY += SOURCE_ROW_GAP;
  }

  result.signals.input.forEach((signalName, index) => {
    const inputElement = createInputElement(scope, layout.columns.sourceX, sourceCursorY, signalName);
    inputs.push(inputElement);
    inputSources[signalName] = {
      signal: signalName,
      positive: inputElement.output1,
      positiveElement: inputElement,
    };

    if (requirements.negativeInputSignals.has(signalName)) {
      const inverter = createInputInverter(
        scope,
        layout.columns.inverterX,
        sourceCursorY + 40,
        signalName,
      );
      gates.push(inverter);

      const laneOffset = nextFanoutIndex(fanoutRegistry, inputElement.output1);
      connections.push(
        createOrthogonalConnection(scope, inputElement.output1, inverter.inp1, laneOffset),
      );

      inputSources[signalName].negative = inverter.output1;
      inputSources[signalName].negativeElement = inverter;
    }

    sourceCursorY += SOURCE_ROW_GAP;
  });

  result.nextStateLogic.forEach((logic, index) => {
    const logicLayout = layout.nextState[index];
    const flipFlop = createFlipFlop(scope, layout.columns.flipFlopX, logicLayout.rootY, result.signals.state[index]);
    flipFlops.push(flipFlop);

    stateSources[result.signals.state[index]] = {
      signal: result.signals.state[index],
      positive: flipFlop.qOutput,
      negative: flipFlop.qInvOutput,
      positiveElement: flipFlop,
      negativeElement: flipFlop,
    };
  });

  if (result.stateBitCount > 0) {
    const clockSource = inputSources.CLK?.positive;
    const resetSource = inputSources.RESET?.positive;
    const presetOneSource = constantSources.CONST_1?.positive;

    flipFlops.forEach((flipFlop, index) => {
      if (clockSource) {
        const clockLaneOffset = nextFanoutIndex(fanoutRegistry, clockSource);
        connections.push(
          createOrthogonalConnection(scope, clockSource, flipFlop.clockInp, clockLaneOffset),
        );
      }

      if (resetSource) {
        const resetLaneOffset = nextFanoutIndex(fanoutRegistry, resetSource);
        connections.push(
          createOrthogonalConnection(scope, resetSource, flipFlop.reset, resetLaneOffset),
        );
      }

      if (initialStateBits[index] === 1) {
        if (!presetOneSource) {
          throw new Error(
            `Circuit builder: preset source for initial state bit ${index} is unavailable.`,
          );
        }

        const presetLaneOffset = nextFanoutIndex(fanoutRegistry, presetOneSource);
        connections.push(
          createOrthogonalConnection(scope, presetOneSource, flipFlop.preset, presetLaneOffset),
        );
      }
    });
  }

  const outputElements = result.signals.output.map((signalName, index) => {
    const outputLayout = layout.outputs[index];
    const outputElement = createOutputElement(
      scope,
      layout.columns.outputX,
      outputLayout?.rootY ?? layout.origin.y,
      signalName,
    );
    outputs.push(outputElement);
    return outputElement;
  });

  const signalLookup = createSignalLookup(inputSources, stateSources, constantSources);

  result.nextStateLogic.forEach((logic, index) => {
    const artifacts = buildLogicFunction(
      scope,
      logic,
      layout.nextState[index],
      layout.columns.nextStateRootX,
      layout.columns.nextStateTermX,
      signalLookup,
      flipFlops[index].dInp,
      fanoutRegistry,
    );

    gates.push(...artifacts.gates);
    intermediateNodes.push(...artifacts.intermediateNodes);
    connections.push(...artifacts.connections);
  });

  result.outputLogic.forEach((logic, index) => {
    const artifacts = buildLogicFunction(
      scope,
      logic,
      layout.outputs[index],
      layout.columns.outputLogicRootX,
      layout.columns.outputLogicTermX,
      signalLookup,
      outputElements[index].inp1,
      fanoutRegistry,
    );

    gates.push(...artifacts.gates);
    intermediateNodes.push(...artifacts.intermediateNodes);
    connections.push(...artifacts.connections);
  });

  scope.timeStamp = Date.now();
  update(scope, true);

  if (options.centerOnBuild !== false) {
    scope.centerFocus(false);
    update(scope, true);
  }

  scheduleBackup(scope);

  if (options.announce) {
    showMessage("FSM synthesis complete. Circuit placed on canvas.");
  }

  return {
    scope,
    layout,
    inputs,
    outputs,
    flipFlops,
    gates,
    constants,
    intermediateNodes,
    connections,
    signalSources: {
      inputs: inputSources,
      states: stateSources,
    },
    counts: {
      inputs: inputs.length,
      outputs: outputs.length,
      flipFlops: flipFlops.length,
      gates: gates.length,
      constants: constants.length,
      intermediateNodes: intermediateNodes.length,
      wires: scope.wires.length - startWireCount,
    },
  };
}

export default buildCircuitFromMooreSynthesis;
