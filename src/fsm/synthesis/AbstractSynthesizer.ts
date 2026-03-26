import FSMGraph, { FSMGraphSnapshot, FSMMachineType } from "../core/FSMGraph";

export type SynthesisIssueSeverity = "error" | "warning";

export interface SynthesisIssue {
  code: string;
  severity: SynthesisIssueSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export interface SynthesisValidationResult {
  isValid: boolean;
  issues: SynthesisIssue[];
  errors: SynthesisIssue[];
  warnings: SynthesisIssue[];
}

export interface SynthesisMetadata {
  machineType: FSMMachineType;
  generatedAt: string;
  graphId?: string;
  graphVersion?: string;
}

export default abstract class AbstractSynthesizer<TResult, TOptions = undefined> {
  protected readonly graph: FSMGraph;

  constructor(graph: FSMGraph) {
    this.graph = graph;
  }

  abstract readonly machineType: FSMMachineType;

  abstract validate(options?: TOptions): SynthesisValidationResult;

  abstract synthesize(options?: TOptions): TResult;

  protected createIssue(
    severity: SynthesisIssueSeverity,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ): SynthesisIssue {
    return {
      code,
      severity,
      message,
      ...(details ? { details } : {}),
    };
  }

  protected buildValidationResult(issues: SynthesisIssue[]): SynthesisValidationResult {
    const errors = issues.filter((issue) => issue.severity === "error");
    const warnings = issues.filter((issue) => issue.severity === "warning");

    return {
      isValid: errors.length === 0,
      issues,
      errors,
      warnings,
    };
  }

  protected assertMachineType() {
    if (this.graph.machineType !== this.machineType) {
      throw new Error(
        `Synthesizer for "${this.machineType}" machines cannot process "${this.graph.machineType}" graphs.`,
      );
    }
  }

  protected createMetadata(): SynthesisMetadata {
    return {
      machineType: this.machineType,
      generatedAt: new Date().toISOString(),
      graphId: this.graph.metadata.graphId,
      graphVersion: this.graph.metadata.version,
    };
  }

  protected createGraphSnapshot(): FSMGraphSnapshot {
    return this.graph.toSnapshot();
  }
}
