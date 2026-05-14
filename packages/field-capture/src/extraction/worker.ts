import type { CaptureArtifactId, ExtractionRunId, TenantId } from '../lib/ids.js';
import {
  type IdempotencyStore,
  extractKey,
} from '../domain/idempotency.js';
import {
  type Buckie,
  ExtractionOutputSchema,
  type TenantContext,
} from '../domain/buckie.js';
import type { CaptureArtifactRepository } from '../storage/repositories.js';
import type { InteractionService } from '../interactions/service.js';

/**
 * Where does TenantContext come from? It's the per-tenant snapshot of active
 * projects, recent stakeholders, parcel ontology, and the sender's prior
 * interactions. The worker doesn't build this — production wires in an
 * adapter that pulls from the tenant directory. For v0 we accept a function
 * that returns the context for a given (tenant, sender artifact).
 */
export interface TenantContextProvider {
  load(args: {
    readonly tenantId: TenantId;
    readonly captureArtifactId: CaptureArtifactId;
  }): Promise<TenantContext>;
}

interface Deps {
  readonly idempotency: IdempotencyStore;
  readonly artifacts: CaptureArtifactRepository;
  readonly buckie: Buckie;
  readonly tenantContext: TenantContextProvider;
  readonly interactions: InteractionService;
}

export type ExtractOutcome =
  | {
      readonly kind: 'extracted';
      readonly draftInteractionIds: ReadonlyArray<string>;
      readonly replayed: boolean;
    }
  | { readonly kind: 'skipped'; readonly reason: string };

/**
 * Process an `extract` job. Idempotency-keyed on (artifactId, runId): every
 * extraction run is distinct, so re-derivation with a NEW runId always runs
 * (producing new draft Interaction rows), while a retry of the SAME runId
 * after a partial failure observes the original drafts.
 *
 * This is the load-bearing piece of the "confirmed never overwritten by
 * re-derivation" invariant: re-derivation never touches existing rows —
 * it emits new drafts via InteractionService.createDraftsFromExtraction,
 * which only calls appendVersion on brand-new Interaction ids.
 */
export const handleExtractJob = async (
  deps: Deps,
  args: {
    readonly captureArtifactId: CaptureArtifactId;
    readonly runId: ExtractionRunId;
  },
): Promise<ExtractOutcome> => {
  const artifact = await deps.artifacts.get(args.captureArtifactId);
  if (!artifact) return { kind: 'skipped', reason: 'artifact_not_found' };
  const hasContent =
    (artifact.rawText !== null && artifact.rawText.length > 0) ||
    (artifact.transcriptText !== null && artifact.transcriptText.length > 0);
  if (!hasContent) return { kind: 'skipped', reason: 'no_content_to_extract' };

  const guard = await deps.idempotency.runOnce(
    extractKey(args.captureArtifactId, args.runId),
    async () => {
      const tenantContext = await deps.tenantContext.load({
        tenantId: artifact.tenantId,
        captureArtifactId: args.captureArtifactId,
      });
      const rawOutput = await deps.buckie.extract({
        artifact,
        runId: args.runId,
        tenantContext,
      });
      // Re-validate the extractor output at the boundary even though the
      // type system says it conforms — we don't trust extractor implementations
      // to honor the contract, and a bad row should fail loudly here rather
      // than corrupting Interaction state downstream.
      const output = ExtractionOutputSchema.parse(rawOutput);
      const drafts = await deps.interactions.createDraftsFromExtraction({
        tenantId: artifact.tenantId,
        sourceArtifactId: args.captureArtifactId,
        runId: args.runId,
        extracted: output.interactions,
      });
      await deps.artifacts.setProcessingStatus({
        id: args.captureArtifactId,
        status: 'extracted',
      });
      return drafts.map((d) => d.id as string);
    },
  );

  return {
    kind: 'extracted',
    draftInteractionIds: guard.outcome,
    replayed: guard.kind === 'replayed',
  };
};
