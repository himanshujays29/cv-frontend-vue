import { describe, expect, it } from "vitest";

import FSMGraph from "../core/FSMGraph";
import { synthesizeMooreMachine, validateMooreMachine } from "./mooreSynthesizer";

function createTwoStateMooreMachine() {
  const graph = new FSMGraph({ machineType: "moore" });

  graph.addState({
    id: "s0",
    name: "q0",
    output: "0",
    isInitial: true,
    x: 120,
    y: 160,
  });
  graph.addState({
    id: "s1",
    name: "q1",
    output: "1",
    x: 320,
    y: 160,
  });

  graph.addTransition({ id: "t00", from: "s0", to: "s0", input: "0" });
  graph.addTransition({ id: "t01", from: "s0", to: "s1", input: "1" });
  graph.addTransition({ id: "t10", from: "s1", to: "s0", input: "0" });
  graph.addTransition({ id: "t11", from: "s1", to: "s1", input: "1" });

  return graph;
}

function createFourStateMooreMachine() {
  const graph = new FSMGraph({ machineType: "moore" });

  const states = [
    { id: "s0", name: "q0", output: "00", x: 120, y: 140 },
    { id: "s1", name: "q1", output: "01", x: 320, y: 140 },
    { id: "s2", name: "q2", output: "10", x: 120, y: 340 },
    { id: "s3", name: "q3", output: "11", x: 320, y: 340 },
  ] as const;

  states.forEach((state, index) => {
    graph.addState({
      ...state,
      isInitial: index === 0,
    });
  });

  const targetByInput = new Map<string, string>([
    ["00", "s0"],
    ["01", "s1"],
    ["10", "s2"],
    ["11", "s3"],
  ]);

  for (const state of states) {
    for (const [input, to] of targetByInput.entries()) {
      graph.addTransition({
        id: `${state.id}_${input}`,
        from: state.id,
        to,
        input,
      });
    }
  }

  return graph;
}

describe("mooreSynthesizer", () => {
  it("synthesizes a known 2-state Moore machine", () => {
    const graph = createTwoStateMooreMachine();
    const validation = validateMooreMachine(graph);
    const result = synthesizeMooreMachine(graph);

    expect(validation.isValid).toBe(true);
    expect(result.alphabet).toEqual(["0", "1"]);
    expect(result.stateBitCount).toBe(1);
    expect(result.inputBitCount).toBe(1);
    expect(result.outputBitCount).toBe(1);
    expect(
      result.encodingTable.map((row) => ({
        state: row.stateName,
        code: row.code,
        output: row.output,
      })),
    ).toEqual([
      { state: "q0", code: "0", output: "0" },
      { state: "q1", code: "1", output: "1" },
    ]);
    expect(result.transitionTable).toHaveLength(4);
    expect(result.booleanExpressions.nextState).toEqual(["NS0 = I0"]);
    expect(result.booleanExpressions.output).toEqual(["O0 = S0"]);
    expect(result.booleanExpressions.dInput).toEqual(["D0 = I0"]);
  });

  it("synthesizes a known 4-state Moore machine", () => {
    const graph = createFourStateMooreMachine();
    const result = synthesizeMooreMachine(graph);

    expect(result.validation.isValid).toBe(true);
    expect(result.alphabet).toEqual(["00", "01", "10", "11"]);
    expect(result.stateBitCount).toBe(2);
    expect(result.inputBitCount).toBe(2);
    expect(result.outputBitCount).toBe(2);
    expect(result.transitionTable).toHaveLength(16);
    expect(result.outputTable).toHaveLength(4);
    expect(result.encodingTable.map((row) => row.code)).toEqual(["00", "01", "10", "11"]);
    expect(result.booleanExpressions.nextState).toEqual(["NS0 = I0", "NS1 = I1"]);
    expect(result.booleanExpressions.output).toEqual(["O0 = S0", "O1 = S1"]);
    expect(result.booleanExpressions.dInput).toEqual(["D0 = I0", "D1 = I1"]);
  });
});
