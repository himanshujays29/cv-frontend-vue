import FSMGraph from "../core/FSMGraph";
import FSMState from "../core/FSMState";
import FSMTransition from "../core/FSMTransition";
import encodeStates, { EncodedState, StateEncodingResult } from "./stateEncoder";
import AbstractSynthesizer, {
  SynthesisIssue,
  SynthesisMetadata,
  SynthesisValidationResult,
} from "./AbstractSynthesizer";
import minimizeBooleanFunction, {
  BooleanExpressionFormatOptions,
  QmcMinimizationResult,
} from "./quine-mccluskey";

const DEFAULT_STATE_SIGNAL_PREFIX = "S";
const DEFAULT_INPUT_SIGNAL_PREFIX = "I";
const DEFAULT_NEXT_STATE_SIGNAL_PREFIX = "NS";
const DEFAULT_OUTPUT_SIGNAL_PREFIX = "O";

function isBinaryToken(value: string) {
  return /^[01]+$/u.test(value);
}

function createSignalNames(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}

function binaryStringToBits(value: string) {
  return value.split("").map((bit) => Number(bit));
}

function bitsToNumber(bits: number[]) {
  if (bits.length === 0) {
    return 0;
  }

  return Number.parseInt(bits.join(""), 2);
}

function sortBinaryTokens(tokens: string[]) {
  return [...tokens].sort((left, right) => {
    if (left.length !== right.length) {
      return left.length - right.length;
    }

    return left.localeCompare(right);
  });
}

function createStateLabel(state: FSMState) {
  return state.name;
}

function createTransitionLookupKey(stateId: string, input: string) {
  return `${stateId}::${input}`;
}

function createEquation(signalName: string, expression: string) {
  return `${signalName} = ${expression}`;
}

export interface MooreSynthesizerOptions {
  expressionFormat?: BooleanExpressionFormatOptions;
  preserveAlphabetOrder?: boolean;
  stateSignalPrefix?: string;
  inputSignalPrefix?: string;
  nextStateSignalPrefix?: string;
  outputSignalPrefix?: string;
  minimumStateBitCount?: number;
}

export interface MooreStateEncodingRow {
  stateId: string;
  stateName: string;
  stateLabel: string;
  code: string;
  bits: number[];
  output: string;
  outputBits: number[];
  isInitial: boolean;
  isFinal: boolean;
}

export interface MooreTransitionTableRow {
  rowIndex: number;
  minterm: number;
  transitionId: string;
  fromStateId: string;
  fromStateName: string;
  fromStateCode: string;
  fromStateBits: number[];
  inputSymbol: string;
  inputBits: number[];
  toStateId: string;
  toStateName: string;
  toStateCode: string;
  toStateBits: number[];
}

export interface MooreOutputTableRow {
  rowIndex: number;
  minterm: number;
  stateId: string;
  stateName: string;
  stateCode: string;
  stateBits: number[];
  output: string;
  outputBits: number[];
}

export interface MooreBooleanFunction {
  bitIndex: number;
  signalName: string;
  equation: string;
  expression: string;
  minterms: number[];
  result: QmcMinimizationResult;
}

export interface MooreSynthesisValidationResult extends SynthesisValidationResult {
  alphabet: string[];
  inputBitCount: number | null;
  outputBitCount: number | null;
}

export interface MooreSynthesisResult {
  metadata: SynthesisMetadata;
  validation: MooreSynthesisValidationResult;
  graph: ReturnType<FSMGraph["toSnapshot"]>;
  alphabet: string[];
  inputBitCount: number;
  outputBitCount: number;
  stateBitCount: number;
  signals: {
    state: string[];
    input: string[];
    nextState: string[];
    output: string[];
    dInput: string[];
  };
  encoding: StateEncodingResult<FSMState>;
  encodingTable: MooreStateEncodingRow[];
  transitionTable: MooreTransitionTableRow[];
  outputTable: MooreOutputTableRow[];
  nextStateLogic: MooreBooleanFunction[];
  outputLogic: MooreBooleanFunction[];
  dInputLogic: MooreBooleanFunction[];
  booleanExpressions: {
    nextState: string[];
    output: string[];
    dInput: string[];
  };
}

export class MooreSynthesisValidationError extends Error {
  readonly validation: MooreSynthesisValidationResult;

  constructor(validation: MooreSynthesisValidationResult) {
    super(
      validation.errors[0]?.message ??
        "Moore machine synthesis failed because the FSM is not valid.",
    );
    this.name = "MooreSynthesisValidationError";
    this.validation = validation;
  }
}

export default class MooreSynthesizer extends AbstractSynthesizer<
  MooreSynthesisResult,
  MooreSynthesizerOptions
> {
  readonly machineType = "moore" as const;

  validate(options: MooreSynthesizerOptions = {}): MooreSynthesisValidationResult {
    const issues: SynthesisIssue[] = [];

    if (this.graph.machineType !== this.machineType) {
      issues.push(
        this.createIssue(
          "error",
          "machine-type-mismatch",
          `Expected a Moore machine graph, received "${this.graph.machineType}".`,
          {
            expected: this.machineType,
            actual: this.graph.machineType,
          },
        ),
      );
    }

    const states = this.graph.listStates();
    const transitions = this.graph.listTransitions();

    if (states.length === 0) {
      issues.push(
        this.createIssue("error", "missing-states", "Add at least one state before synthesis."),
      );
    }

    if (transitions.length === 0) {
      issues.push(
        this.createIssue(
          "error",
          "missing-transitions",
          "Add at least one transition before synthesis.",
        ),
      );
    }

    const initialStates = this.graph.getInitialStates();

    if (initialStates.length !== 1) {
      issues.push(
        this.createIssue(
          "error",
          "invalid-initial-state-count",
          `Exactly one initial state is required; found ${initialStates.length}.`,
          {
            initialStateIds: initialStates.map((state) => state.id),
            count: initialStates.length,
          },
        ),
      );
    }

    const missingOutputStates = states.filter((state) => !state.hasOutput);

    if (missingOutputStates.length > 0) {
      issues.push(
        this.createIssue(
          "error",
          "missing-state-output",
          "Every state must define a Moore output before synthesis.",
          {
            stateIds: missingOutputStates.map((state) => state.id),
          },
        ),
      );
    }

    const unlabeledTransitions = transitions.filter((transition) => !transition.hasAssignedInput);

    if (unlabeledTransitions.length > 0) {
      issues.push(
        this.createIssue(
          "error",
          "missing-transition-input",
          "Every transition must define a binary input label before synthesis.",
          {
            transitionIds: unlabeledTransitions.map((transition) => transition.id),
          },
        ),
      );
    }

    const alphabet = this.getAlphabet(options);

    if (alphabet.length === 0) {
      issues.push(
        this.createIssue(
          "error",
          "missing-alphabet",
          "The input alphabet could not be inferred from transition labels.",
        ),
      );
    }

    const invalidAlphabetSymbols = alphabet.filter((input) => !isBinaryToken(input));
    const inputBitCount =
      invalidAlphabetSymbols.length === 0 && alphabet.length > 0 ? alphabet[0].length : null;

    if (invalidAlphabetSymbols.length > 0) {
      issues.push(
        this.createIssue(
          "error",
          "invalid-input-symbol",
          "All transition labels must be binary strings such as 0, 1, 00, or 11.",
          {
            symbols: invalidAlphabetSymbols,
          },
        ),
      );
    }

    if (inputBitCount !== null && alphabet.some((symbol) => symbol.length !== inputBitCount)) {
      issues.push(
        this.createIssue(
          "error",
          "inconsistent-input-width",
          "All transition labels must use the same binary input width.",
          {
            alphabet,
          },
        ),
      );
    }

    const outputValues = states
      .map((state) => state.output)
      .filter((output): output is string => typeof output === "string");
    const invalidOutputs = outputValues.filter((output) => !isBinaryToken(output));
    const outputBitCount =
      invalidOutputs.length === 0 && outputValues.length > 0 ? outputValues[0].length : null;

    if (invalidOutputs.length > 0) {
      issues.push(
        this.createIssue(
          "error",
          "invalid-state-output",
          "All Moore outputs must be binary strings such as 0, 1, 00, or 11.",
          {
            outputs: invalidOutputs,
          },
        ),
      );
    }

    if (
      outputBitCount !== null &&
      outputValues.some((output) => output.length !== outputBitCount)
    ) {
      issues.push(
        this.createIssue(
          "error",
          "inconsistent-output-width",
          "All Moore outputs must use the same output width.",
          {
            outputs: outputValues,
          },
        ),
      );
    }

    const duplicateTransitionGroups = this.graph.findDuplicateTransitionGroups();

    if (duplicateTransitionGroups.length > 0) {
      issues.push(
        this.createIssue(
          "error",
          "duplicate-transitions",
          "A deterministic Moore machine cannot have duplicate transitions for the same state and input.",
          {
            conflicts: duplicateTransitionGroups.map((conflict) => ({
              stateId: conflict.stateId,
              input: conflict.input,
              transitionIds: conflict.transitionIds,
            })),
          },
        ),
      );
    }

    if (alphabet.length > 0) {
      const missingCoverage = this.graph.getMissingTransitionCoverage(alphabet);

      if (missingCoverage.length > 0) {
        issues.push(
          this.createIssue(
            "error",
            "incomplete-transition-coverage",
            "Every state must define a transition for each detected input symbol.",
            {
              missingCoverage,
            },
          ),
        );
      }
    }

    const validation = this.buildValidationResult(issues);

    return {
      ...validation,
      alphabet,
      inputBitCount,
      outputBitCount,
    };
  }

  synthesize(options: MooreSynthesizerOptions = {}): MooreSynthesisResult {
    this.assertMachineType();

    const validation = this.validate(options);

    if (!validation.isValid) {
      throw new MooreSynthesisValidationError(validation);
    }

    const states = this.graph.listStates();
    const alphabet = validation.alphabet;
    const inputBitCount = validation.inputBitCount ?? 0;
    const outputBitCount = validation.outputBitCount ?? 0;
    const stateEncoding = encodeStates(states, {
      getId: (state) => state.id,
      minimumBitCount: options.minimumStateBitCount ?? 0,
    });
    const stateBitCount = stateEncoding.bitCount;
    const stateSignals = createSignalNames(
      options.stateSignalPrefix ?? DEFAULT_STATE_SIGNAL_PREFIX,
      stateBitCount,
    );
    const inputSignals = createSignalNames(
      options.inputSignalPrefix ?? DEFAULT_INPUT_SIGNAL_PREFIX,
      inputBitCount,
    );
    const nextStateSignals = createSignalNames(
      options.nextStateSignalPrefix ?? DEFAULT_NEXT_STATE_SIGNAL_PREFIX,
      stateBitCount,
    );
    const outputSignals = createSignalNames(
      options.outputSignalPrefix ?? DEFAULT_OUTPUT_SIGNAL_PREFIX,
      outputBitCount,
    );
    const dInputSignals = createSignalNames("D", stateBitCount);
    const encodedStatesById = stateEncoding.byId;
    const encodingTable = stateEncoding.states.map((encodedState) =>
      this.createEncodingRow(encodedState),
    );
    const transitionLookup = this.createTransitionLookup(states, alphabet);
    const transitionTable = states.flatMap((state, stateIndex) =>
      alphabet.map((inputSymbol, inputIndex) => {
        const transition = transitionLookup.get(createTransitionLookupKey(state.id, inputSymbol));

        if (!transition) {
          throw new Error(
            `Synthesis requires a transition from ${state.name} on input ${inputSymbol}.`,
          );
        }

        const fromEncoding = encodedStatesById.get(state.id);
        const toEncoding = encodedStatesById.get(transition.to);

        if (!fromEncoding || !toEncoding) {
          throw new Error("State encoding table is missing a transition endpoint.");
        }

        const inputBits = binaryStringToBits(inputSymbol);
        const mintermBits = [...fromEncoding.bits, ...inputBits];

        return {
          rowIndex: stateIndex * alphabet.length + inputIndex,
          minterm: bitsToNumber(mintermBits),
          transitionId: transition.id,
          fromStateId: state.id,
          fromStateName: state.name,
          fromStateCode: fromEncoding.code,
          fromStateBits: [...fromEncoding.bits],
          inputSymbol,
          inputBits,
          toStateId: transition.to,
          toStateName: this.requireStateName(transition.to),
          toStateCode: toEncoding.code,
          toStateBits: [...toEncoding.bits],
        };
      }),
    );
    const outputTable = stateEncoding.states.map((encodedState, rowIndex) => {
      const state = encodedState.state;
      const output = state.output ?? "";
      const outputBits = binaryStringToBits(output);

      return {
        rowIndex,
        minterm: bitsToNumber(encodedState.bits),
        stateId: state.id,
        stateName: state.name,
        stateCode: encodedState.code,
        stateBits: [...encodedState.bits],
        output,
        outputBits,
      };
    });
    const nextStateLogic = nextStateSignals.map((signalName, bitIndex) =>
      this.minimizeLogicFunction({
        bitIndex,
        signalName,
        minterms: transitionTable
          .filter((row) => row.toStateBits[bitIndex] === 1)
          .map((row) => row.minterm),
        numVariables: stateBitCount + inputBitCount,
        variableNames: [...stateSignals, ...inputSignals],
        expressionFormat: options.expressionFormat,
      }),
    );
    const outputLogic = outputSignals.map((signalName, bitIndex) =>
      this.minimizeLogicFunction({
        bitIndex,
        signalName,
        minterms: outputTable
          .filter((row) => row.outputBits[bitIndex] === 1)
          .map((row) => row.minterm),
        numVariables: stateBitCount,
        variableNames: stateSignals,
        expressionFormat: options.expressionFormat,
      }),
    );
    const dInputLogic = nextStateLogic.map((logic, bitIndex) => ({
      ...logic,
      bitIndex,
      signalName: dInputSignals[bitIndex],
      equation: createEquation(dInputSignals[bitIndex], logic.expression),
    }));

    return {
      metadata: this.createMetadata(),
      validation,
      graph: this.createGraphSnapshot(),
      alphabet,
      inputBitCount,
      outputBitCount,
      stateBitCount,
      signals: {
        state: stateSignals,
        input: inputSignals,
        nextState: nextStateSignals,
        output: outputSignals,
        dInput: dInputSignals,
      },
      encoding: stateEncoding,
      encodingTable,
      transitionTable,
      outputTable,
      nextStateLogic,
      outputLogic,
      dInputLogic,
      booleanExpressions: {
        nextState: nextStateLogic.map((logic) => logic.equation),
        output: outputLogic.map((logic) => logic.equation),
        dInput: dInputLogic.map((logic) => logic.equation),
      },
    };
  }

  private getAlphabet(options: MooreSynthesizerOptions) {
    const alphabet = this.graph
      .getAlphabet()
      .filter((input): input is string => typeof input === "string" && input.length > 0);

    if (options.preserveAlphabetOrder) {
      return alphabet;
    }

    return sortBinaryTokens(alphabet);
  }

  private createEncodingRow(encodedState: EncodedState<FSMState>): MooreStateEncodingRow {
    const state = encodedState.state;
    const output = state.output ?? "";

    return {
      stateId: state.id,
      stateName: state.name,
      stateLabel: createStateLabel(state),
      code: encodedState.code,
      bits: [...encodedState.bits],
      output,
      outputBits: output === "" ? [] : binaryStringToBits(output),
      isInitial: state.isInitial,
      isFinal: state.isFinal,
    };
  }

  private createTransitionLookup(states: FSMState[], alphabet: string[]) {
    const lookup = new Map<string, FSMTransition>();

    for (const state of states) {
      for (const inputSymbol of alphabet) {
        const transitions = this.graph.getTransitionsForInput(state.id, inputSymbol);

        if (transitions.length > 0) {
          lookup.set(createTransitionLookupKey(state.id, inputSymbol), transitions[0]);
        }
      }
    }

    return lookup;
  }

  private minimizeLogicFunction(options: {
    bitIndex: number;
    signalName: string;
    minterms: number[];
    numVariables: number;
    variableNames: string[];
    expressionFormat?: BooleanExpressionFormatOptions;
  }): MooreBooleanFunction {
    const result = minimizeBooleanFunction({
      numVariables: options.numVariables,
      minterms: options.minterms,
      variableNames: options.variableNames,
      format: options.expressionFormat,
    });

    return {
      bitIndex: options.bitIndex,
      signalName: options.signalName,
      equation: createEquation(options.signalName, result.expression),
      expression: result.expression,
      minterms: [...options.minterms],
      result,
    };
  }

  private requireStateName(stateId: string) {
    const state = this.graph.getState(stateId);

    if (!state) {
      throw new Error(`FSM state "${stateId}" does not exist.`);
    }

    return state.name;
  }
}

export function synthesizeMooreMachine(graph: FSMGraph, options: MooreSynthesizerOptions = {}) {
  return new MooreSynthesizer(graph).synthesize(options);
}

export function validateMooreMachine(graph: FSMGraph, options: MooreSynthesizerOptions = {}) {
  return new MooreSynthesizer(graph).validate(options);
}
