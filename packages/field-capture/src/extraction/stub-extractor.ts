import {
  type Buckie,
  type ExtractionInput,
  type ExtractionOutput,
  ExtractionOutputSchema,
} from '../domain/buckie.js';

/**
 * Default Buckie implementation for v0. Emits a single low-confidence draft
 * Interaction echoing whatever text we have so downstream tests can exercise
 * the full pipeline without an LLM. Real Buckie ships separately.
 */
export class StubExtractor implements Buckie {
  async extract(input: ExtractionInput): Promise<ExtractionOutput> {
    const text =
      input.artifact.rawText ?? input.artifact.transcriptText ?? '';
    const trimmed = text.trim();
    const output: ExtractionOutput = {
      interactions: trimmed.length === 0
        ? []
        : [
            {
              context: 'land',
              kind: 'observation',
              occurredAt: input.artifact.capturedAt.toISOString(),
              summary: trimmed.slice(0, 160),
              projectCandidate: null,
              participants: [],
              objectReferences: [],
              commitments: [],
              details: {},
              overallConfidence: 0,
              fieldConfidence: {},
            },
          ],
      mentionedEntities: [],
      trace: {
        model: 'stub@v0',
        promptVersion: 'stub@v0',
        latencyMs: 0,
        tokensIn: null,
        tokensOut: null,
        rawResponseRef: null,
      },
    };
    return ExtractionOutputSchema.parse(output);
  }
}
