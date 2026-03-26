import { describe, expect, it } from "vitest";

import encodeStates, { getRequiredStateBits } from "./stateEncoder";

describe("stateEncoder", () => {
  it.each([
    { count: 2, expectedBitCount: 1, expectedCodes: ["0", "1"] },
    { count: 3, expectedBitCount: 2, expectedCodes: ["00", "01", "10"] },
    { count: 4, expectedBitCount: 2, expectedCodes: ["00", "01", "10", "11"] },
    { count: 5, expectedBitCount: 3, expectedCodes: ["000", "001", "010", "011", "100"] },
    {
      count: 8,
      expectedBitCount: 3,
      expectedCodes: ["000", "001", "010", "011", "100", "101", "110", "111"],
    },
  ])(
    "encodes $count states using $expectedBitCount bits",
    ({ count, expectedBitCount, expectedCodes }) => {
      const states = Array.from({ length: count }, (_, index) => ({
        id: `q${index}`,
      }));

      const result = encodeStates(states);

      expect(getRequiredStateBits(count)).toBe(expectedBitCount);
      expect(result.bitCount).toBe(expectedBitCount);
      expect(result.states.map((state) => state.code)).toEqual(expectedCodes);
      expect(result.states.map((state) => state.bits.join(""))).toEqual(expectedCodes);
    },
  );

  it("respects a larger minimum bit count when requested", () => {
    const result = encodeStates(
      [
        { id: "q0" },
        { id: "q1" },
      ],
      {
        minimumBitCount: 3,
      },
    );

    expect(result.bitCount).toBe(3);
    expect(result.states.map((state) => state.code)).toEqual(["000", "001"]);
  });
});
