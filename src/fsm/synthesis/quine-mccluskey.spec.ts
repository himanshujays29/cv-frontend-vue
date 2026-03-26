import { describe, expect, it } from "vitest";

import minimizeBooleanFunction from "./quine-mccluskey";

describe("quine-mccluskey", () => {
  it("reduces adjacent minterms to a single variable", () => {
    const result = minimizeBooleanFunction({
      numVariables: 2,
      minterms: [1, 3],
      variableNames: ["A", "B"],
    });

    expect(result.expression).toBe("B");
    expect(result.selectedImplicants.map((implicant) => implicant.pattern)).toEqual(["-1"]);
    expect(result.essentialPrimeImplicants.map((implicant) => implicant.pattern)).toEqual(["-1"]);
  });

  it("uses dont-cares to collapse a function further", () => {
    const result = minimizeBooleanFunction({
      numVariables: 3,
      minterms: [1, 3, 7],
      dontCares: [5],
      variableNames: ["A", "B", "C"],
    });

    expect(result.expression).toBe("C");
    expect(result.selectedImplicants.map((implicant) => implicant.pattern)).toEqual(["--1"]);
  });

  it("returns a constant false function for empty minterms", () => {
    const result = minimizeBooleanFunction({
      numVariables: 3,
      minterms: [],
      variableNames: ["A", "B", "C"],
    });

    expect(result.expression).toBe("0");
    expect(result.isConstant).toBe(true);
    expect(result.constantValue).toBe(0);
    expect(result.selectedImplicants).toEqual([]);
  });

  it("returns a constant true function when every term is covered", () => {
    const result = minimizeBooleanFunction({
      numVariables: 2,
      minterms: [0, 1, 2, 3],
      variableNames: ["A", "B"],
    });

    expect(result.expression).toBe("1");
    expect(result.isConstant).toBe(true);
    expect(result.constantValue).toBe(1);
    expect(result.selectedImplicants.map((implicant) => implicant.pattern)).toEqual(["--"]);
  });
});
