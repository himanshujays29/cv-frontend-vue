import { describe, expect, it } from "vitest";

import {
  FSMImporterError,
  importFSMFromJSON,
  validateFSMJsonPayload,
} from "./fsmImporter";

const VALID_PAYLOAD = {
  type: "moore",
  states: [
    {
      id: "s0",
      name: "q0",
      output: "0",
      isInitial: true,
      isFinal: false,
      x: 140,
      y: 180,
    },
    {
      id: "s1",
      name: "q1",
      output: "1",
      isInitial: false,
      isFinal: true,
      x: 320,
      y: 180,
    },
  ],
  transitions: [
    {
      id: "t00",
      from: "s0",
      to: "s0",
      input: "0",
    },
    {
      id: "t01",
      from: "s0",
      to: "s1",
      input: "1",
    },
    {
      id: "t10",
      from: "s1",
      to: "s0",
      input: "0",
    },
    {
      id: "t11",
      from: "s1",
      to: "s1",
      input: "1",
    },
  ],
  alphabet: ["1", "0"],
  metadata: {
    version: "1.0",
    createdAt: "2026-03-26T00:00:00.000Z",
    updatedAt: "2026-03-26T00:00:00.000Z",
  },
};

describe("fsmImporter", () => {
  it("imports a valid FSM JSON payload", () => {
    const validation = validateFSMJsonPayload(VALID_PAYLOAD);
    const graph = importFSMFromJSON(VALID_PAYLOAD);

    expect(validation.valid).toBe(true);
    expect(validation.payload?.alphabet).toEqual(["0", "1"]);
    expect(validation.warnings).toEqual([]);
    expect(graph.machineType).toBe("moore");
    expect(graph.stateCount).toBe(2);
    expect(graph.transitionCount).toBe(4);
    expect(graph.getInitialState()?.name).toBe("q0");
    expect(graph.getFinalStates().map((state) => state.name)).toEqual(["q1"]);
  });

  it("throws a structured error for malformed JSON", () => {
    try {
      importFSMFromJSON("{ this is not valid json }");
      throw new Error("Expected malformed JSON to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(FSMImporterError);
      expect((error as FSMImporterError).issues.map((issue) => issue.code)).toContain("invalid-json");
    }
  });

  it("rejects payloads with the wrong schema", () => {
    const invalidPayload = {
      type: "moore",
      states: [
        {
          id: "s0",
          name: "q0",
          output: "0",
          isInitial: true,
          isFinal: false,
          x: 0,
          y: 0,
        },
      ],
      transitions: [
        {
          id: "broken",
          from: "missing",
          to: "also-missing",
          input: "0",
        },
      ],
    };

    const validation = validateFSMJsonPayload(invalidPayload);

    expect(validation.valid).toBe(false);
    expect(validation.errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["unknown-transition-from", "unknown-transition-to"]),
    );

    try {
      importFSMFromJSON(invalidPayload);
      throw new Error("Expected invalid schema to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(FSMImporterError);
      expect((error as FSMImporterError).issues.map((issue) => issue.code)).toEqual(
        expect.arrayContaining(["unknown-transition-from", "unknown-transition-to"]),
      );
    }
  });
});
