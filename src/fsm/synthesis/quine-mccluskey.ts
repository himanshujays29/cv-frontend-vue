const DEFAULT_TRUE_SYMBOL = "1";
const DEFAULT_FALSE_SYMBOL = "0";
const DEFAULT_CONJUNCTION_SYMBOL = "·";
const DEFAULT_DISJUNCTION_SYMBOL = " + ";
const DEFAULT_COMPLEMENT_SYMBOL = "'";

type InternalImplicant = {
  pattern: string;
  sourceTerms: Set<number>;
  minterms: Set<number>;
  combined: boolean;
};

type CostTuple = {
  literalCount: number;
  termCount: number;
  signature: string;
};

export interface BooleanExpressionFormatOptions {
  conjunction?: string;
  disjunction?: string;
  complement?: string;
  constantTrue?: string;
  constantFalse?: string;
}

export interface QmcImplicant {
  pattern: string;
  sourceTerms: number[];
  minterms: number[];
  literalCount: number;
}

export interface QmcMinimizationOptions {
  numVariables: number;
  minterms: number[];
  dontCares?: number[];
  variableNames?: string[];
  format?: BooleanExpressionFormatOptions;
}

export interface QmcMinimizationResult {
  numVariables: number;
  variableNames: string[];
  minterms: number[];
  dontCares: number[];
  primeImplicants: QmcImplicant[];
  essentialPrimeImplicants: QmcImplicant[];
  selectedImplicants: QmcImplicant[];
  terms: string[];
  expression: string;
  cost: number;
  isConstant: boolean;
  constantValue?: 0 | 1;
}

function createRangeError(message: string) {
  return new Error(`Quine-McCluskey: ${message}`);
}

function createVariableNames(count: number, prefix = "X") {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}

function uniqueSortedTerms(terms: number[]) {
  return Array.from(new Set(terms)).sort((left, right) => left - right);
}

function validateTerms(terms: number[], numVariables: number, label: string) {
  const maxValue = Math.max(2 ** numVariables - 1, 0);

  for (const term of terms) {
    if (!Number.isInteger(term)) {
      throw createRangeError(`${label} must contain only integers.`);
    }

    if (term < 0 || term > maxValue) {
      throw createRangeError(`${label} value ${term} is outside the valid range 0..${maxValue}.`);
    }
  }
}

function toBinaryString(term: number, numVariables: number) {
  return numVariables === 0 ? "" : term.toString(2).padStart(numVariables, "0");
}

function countOnes(pattern: string) {
  return Array.from(pattern).reduce((count, bit) => count + (bit === "1" ? 1 : 0), 0);
}

function countLiterals(pattern: string) {
  return Array.from(pattern).reduce((count, bit) => count + (bit === "-" ? 0 : 1), 0);
}

function combinePatterns(left: string, right: string) {
  let differenceIndex = -1;

  for (let index = 0; index < left.length; index += 1) {
    const leftBit = left[index];
    const rightBit = right[index];

    if (leftBit === rightBit) {
      continue;
    }

    if (leftBit === "-" || rightBit === "-") {
      return null;
    }

    if (differenceIndex !== -1) {
      return null;
    }

    differenceIndex = index;
  }

  if (differenceIndex === -1) {
    return null;
  }

  return `${left.slice(0, differenceIndex)}-${left.slice(differenceIndex + 1)}`;
}

function mergeImplicants(left: InternalImplicant, right: InternalImplicant, pattern: string) {
  return {
    pattern,
    sourceTerms: new Set([...left.sourceTerms, ...right.sourceTerms]),
    minterms: new Set([...left.minterms, ...right.minterms]),
    combined: false,
  };
}

function mergeImplicantIntoMap(
  collection: Map<string, InternalImplicant>,
  implicant: InternalImplicant,
) {
  const existingImplicant = collection.get(implicant.pattern);

  if (!existingImplicant) {
    collection.set(implicant.pattern, implicant);
    return;
  }

  for (const term of implicant.sourceTerms) {
    existingImplicant.sourceTerms.add(term);
  }

  for (const minterm of implicant.minterms) {
    existingImplicant.minterms.add(minterm);
  }
}

function buildPrimeImplicants(minterms: number[], dontCares: number[], numVariables: number) {
  const mintermSet = new Set(minterms);
  const workingImplicants = uniqueSortedTerms([...minterms, ...dontCares]).map((term) => ({
    pattern: toBinaryString(term, numVariables),
    sourceTerms: new Set([term]),
    minterms: mintermSet.has(term) ? new Set([term]) : new Set<number>(),
    combined: false,
  }));
  const primeImplicants = new Map<string, InternalImplicant>();

  let currentLevel = workingImplicants;

  while (currentLevel.length > 0) {
    const groupedByOnes = new Map<number, InternalImplicant[]>();

    for (const implicant of currentLevel) {
      implicant.combined = false;
      const ones = countOnes(implicant.pattern);
      const group = groupedByOnes.get(ones) ?? [];
      group.push(implicant);
      groupedByOnes.set(ones, group);
    }

    const nextLevel = new Map<string, InternalImplicant>();
    const sortedGroupKeys = Array.from(groupedByOnes.keys()).sort((left, right) => left - right);

    for (const groupKey of sortedGroupKeys) {
      const currentGroup = groupedByOnes.get(groupKey) ?? [];
      const nextGroup = groupedByOnes.get(groupKey + 1) ?? [];

      for (const leftImplicant of currentGroup) {
        for (const rightImplicant of nextGroup) {
          const combinedPattern = combinePatterns(leftImplicant.pattern, rightImplicant.pattern);

          if (!combinedPattern) {
            continue;
          }

          leftImplicant.combined = true;
          rightImplicant.combined = true;
          mergeImplicantIntoMap(
            nextLevel,
            mergeImplicants(leftImplicant, rightImplicant, combinedPattern),
          );
        }
      }
    }

    for (const implicant of currentLevel) {
      if (!implicant.combined && implicant.minterms.size > 0) {
        mergeImplicantIntoMap(primeImplicants, implicant);
      }
    }

    currentLevel = Array.from(nextLevel.values());
  }

  return Array.from(primeImplicants.values()).sort((left, right) =>
    left.pattern.localeCompare(right.pattern),
  );
}

function buildMintermCoverageMap(primeImplicants: InternalImplicant[]) {
  const mintermToPrimeIndices = new Map<number, number[]>();

  primeImplicants.forEach((implicant, index) => {
    implicant.minterms.forEach((minterm) => {
      const coveringImplicants = mintermToPrimeIndices.get(minterm) ?? [];
      coveringImplicants.push(index);
      mintermToPrimeIndices.set(minterm, coveringImplicants);
    });
  });

  return mintermToPrimeIndices;
}

function collectEssentialPrimeIndices(
  primeImplicants: InternalImplicant[],
  minterms: number[],
  mintermToPrimeIndices = buildMintermCoverageMap(primeImplicants),
) {
  const essentialIndices = new Set<number>();

  for (const minterm of minterms) {
    const coveringImplicants = mintermToPrimeIndices.get(minterm) ?? [];

    if (coveringImplicants.length === 1) {
      essentialIndices.add(coveringImplicants[0]);
    }
  }

  return essentialIndices;
}

function compareCostTuple(left: CostTuple, right: CostTuple) {
  if (left.literalCount !== right.literalCount) {
    return left.literalCount - right.literalCount;
  }

  if (left.termCount !== right.termCount) {
    return left.termCount - right.termCount;
  }

  return left.signature.localeCompare(right.signature);
}

function calculateCostTuple(implicants: InternalImplicant[]) {
  return {
    literalCount: implicants.reduce(
      (count, implicant) => count + countLiterals(implicant.pattern),
      0,
    ),
    termCount: implicants.length,
    signature: implicants
      .map((implicant) => implicant.pattern)
      .sort((left, right) => left.localeCompare(right))
      .join("|"),
  };
}

function selectMinimalCover(primeImplicants: InternalImplicant[], minterms: number[]) {
  if (minterms.length === 0) {
    return [];
  }

  const mintermToPrimeIndices = buildMintermCoverageMap(primeImplicants);
  const essentialIndices = collectEssentialPrimeIndices(
    primeImplicants,
    minterms,
    mintermToPrimeIndices,
  );

  const essentialImplicants = Array.from(essentialIndices).map((index) => primeImplicants[index]);
  const coveredByEssential = new Set<number>();

  for (const implicant of essentialImplicants) {
    implicant.minterms.forEach((minterm) => coveredByEssential.add(minterm));
  }

  const uncoveredMinterms = minterms.filter((minterm) => !coveredByEssential.has(minterm));

  if (uncoveredMinterms.length === 0) {
    return essentialImplicants;
  }

  let bestIndices: number[] | null = null;
  let bestCost: CostTuple | null = null;

  function search(selectedIndices: number[], uncovered: number[]) {
    const currentImplicants = selectedIndices.map((index) => primeImplicants[index]);
    const currentCost = calculateCostTuple(currentImplicants);

    if (bestCost && compareCostTuple(currentCost, bestCost) >= 0) {
      return;
    }

    if (uncovered.length === 0) {
      bestIndices = [...selectedIndices];
      bestCost = currentCost;
      return;
    }

    const targetMinterm = uncovered.reduce((bestMinterm, currentMinterm) => {
      const bestCoverageSize = (mintermToPrimeIndices.get(bestMinterm) ?? []).filter(
        (index) => !selectedIndices.includes(index),
      ).length;
      const currentCoverageSize = (mintermToPrimeIndices.get(currentMinterm) ?? []).filter(
        (index) => !selectedIndices.includes(index),
      ).length;

      return currentCoverageSize < bestCoverageSize ? currentMinterm : bestMinterm;
    });

    const candidateIndices = (mintermToPrimeIndices.get(targetMinterm) ?? [])
      .filter((index) => !selectedIndices.includes(index))
      .sort(
        (left, right) =>
          countLiterals(primeImplicants[left].pattern) -
          countLiterals(primeImplicants[right].pattern),
      );

    for (const candidateIndex of candidateIndices) {
      const nextSelectedIndices = [...selectedIndices, candidateIndex];
      const nextUncovered = uncovered.filter(
        (minterm) => !primeImplicants[candidateIndex].minterms.has(minterm),
      );
      search(nextSelectedIndices, nextUncovered);
    }
  }

  search([], uncoveredMinterms);

  const additionalImplicants = (bestIndices ?? []).map((index) => primeImplicants[index]);
  const selectedImplicants = [...essentialImplicants];

  for (const implicant of additionalImplicants) {
    if (!selectedImplicants.includes(implicant)) {
      selectedImplicants.push(implicant);
    }
  }

  return selectedImplicants.sort((left, right) => left.pattern.localeCompare(right.pattern));
}

function toPublicImplicant(implicant: InternalImplicant): QmcImplicant {
  return {
    pattern: implicant.pattern,
    sourceTerms: Array.from(implicant.sourceTerms).sort((left, right) => left - right),
    minterms: Array.from(implicant.minterms).sort((left, right) => left - right),
    literalCount: countLiterals(implicant.pattern),
  };
}

export function formatImplicant(
  pattern: string,
  variableNames = createVariableNames(pattern.length),
  options: BooleanExpressionFormatOptions = {},
) {
  const conjunction = options.conjunction ?? DEFAULT_CONJUNCTION_SYMBOL;
  const complement = options.complement ?? DEFAULT_COMPLEMENT_SYMBOL;
  const constantTrue = options.constantTrue ?? DEFAULT_TRUE_SYMBOL;

  const tokens: string[] = [];

  pattern.split("").forEach((bit, index) => {
    if (bit === "-") {
      return;
    }

    const variableName = variableNames[index] ?? `X${index}`;
    tokens.push(bit === "0" ? `${variableName}${complement}` : variableName);
  });

  return tokens.length === 0 ? constantTrue : tokens.join(conjunction);
}

export function formatBooleanExpression(
  patterns: string[],
  variableNames = createVariableNames(patterns[0]?.length ?? 0),
  options: BooleanExpressionFormatOptions = {},
) {
  const constantFalse = options.constantFalse ?? DEFAULT_FALSE_SYMBOL;
  const constantTrue = options.constantTrue ?? DEFAULT_TRUE_SYMBOL;
  const disjunction = options.disjunction ?? DEFAULT_DISJUNCTION_SYMBOL;

  if (patterns.length === 0) {
    return constantFalse;
  }

  const terms = patterns.map((pattern) => formatImplicant(pattern, variableNames, options));

  if (terms.some((term) => term === constantTrue)) {
    return constantTrue;
  }

  return terms.join(disjunction);
}

export function minimizeBooleanFunction(options: QmcMinimizationOptions): QmcMinimizationResult {
  if (!Number.isInteger(options.numVariables) || options.numVariables < 0) {
    throw createRangeError("numVariables must be a non-negative integer.");
  }

  const minterms = uniqueSortedTerms(options.minterms);
  const dontCareCandidates = uniqueSortedTerms(options.dontCares ?? []).filter(
    (dontCare) => !minterms.includes(dontCare),
  );

  validateTerms(minterms, options.numVariables, "minterms");
  validateTerms(dontCareCandidates, options.numVariables, "dontCares");

  const variableNames = options.variableNames ?? createVariableNames(options.numVariables);

  if (variableNames.length !== options.numVariables) {
    throw createRangeError("variableNames length must match numVariables.");
  }

  if (minterms.length === 0) {
    return {
      numVariables: options.numVariables,
      variableNames,
      minterms,
      dontCares: dontCareCandidates,
      primeImplicants: [],
      essentialPrimeImplicants: [],
      selectedImplicants: [],
      terms: [],
      expression: options.format?.constantFalse ?? DEFAULT_FALSE_SYMBOL,
      cost: 0,
      isConstant: true,
      constantValue: 0,
    };
  }

  const primeImplicants = buildPrimeImplicants(minterms, dontCareCandidates, options.numVariables);
  const selectedImplicants = selectMinimalCover(primeImplicants, minterms);
  const essentialPrimeImplicants = Array.from(
    collectEssentialPrimeIndices(primeImplicants, minterms),
  ).map((index) => primeImplicants[index]);
  const selectedPatterns = selectedImplicants.map((implicant) => implicant.pattern);
  const terms = selectedPatterns.map((pattern) =>
    formatImplicant(pattern, variableNames, options.format),
  );
  const expression = formatBooleanExpression(selectedPatterns, variableNames, options.format);
  const cost = selectedImplicants.reduce(
    (literalCount, implicant) => literalCount + countLiterals(implicant.pattern),
    0,
  );

  return {
    numVariables: options.numVariables,
    variableNames,
    minterms,
    dontCares: dontCareCandidates,
    primeImplicants: primeImplicants.map(toPublicImplicant),
    essentialPrimeImplicants: essentialPrimeImplicants.map(toPublicImplicant),
    selectedImplicants: selectedImplicants.map(toPublicImplicant),
    terms,
    expression,
    cost,
    isConstant: expression === (options.format?.constantTrue ?? DEFAULT_TRUE_SYMBOL),
    constantValue:
      expression === (options.format?.constantTrue ?? DEFAULT_TRUE_SYMBOL) ? 1 : undefined,
  };
}

export default minimizeBooleanFunction;
