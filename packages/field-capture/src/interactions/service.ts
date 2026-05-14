import type {
  CaptureArtifactId,
  ExtractionRunId,
  InteractionId,
  TenantId,
  UserId,
} from '../lib/ids.js';
import { newInteractionId } from '../lib/ids.js';
import type { Clock } from '../lib/clock.js';
import {
  type IdempotencyStore,
  transitionKey,
} from '../domain/idempotency.js';
import type { InteractionVersion } from '../domain/interaction.js';
import type { ExtractedInteraction } from '../domain/buckie.js';
import type { InteractionRepository } from '../storage/repositories.js';
import { err, ok, type Result } from '../lib/result.js';
import {
  applyTransition,
  type InteractionEditPatch,
  type TransitionError,
} from './state-machine.js';

export type ServiceError =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'transition'; readonly cause: TransitionError };

interface Deps {
  readonly clock: Clock;
  readonly idempotency: IdempotencyStore;
  readonly interactions: InteractionRepository;
}

/**
 * Convert a Buckie ExtractedInteraction into an initial v1 draft
 * InteractionVersion row.
 *
 * The mapping is deliberately mechanical — we do not do entity resolution
 * here. Stakeholder/parcel candidates remain unresolved in the draft until
 * the agent confirms or the disambiguation surface (item 6 in the PDF)
 * resolves them. The `stakeholderId` / `parcelId` fields are left null
 * for candidates that haven't been resolved.
 */
const draftFromExtracted = (args: {
  tenantId: TenantId;
  extracted: ExtractedInteraction;
  sourceArtifactId: CaptureArtifactId;
  runId: ExtractionRunId;
  now: Date;
}): InteractionVersion => {
  const { tenantId, extracted, sourceArtifactId, runId, now } = args;
  return {
    id: newInteractionId(),
    tenantId,
    version: 1,
    status: 'draft',
    projectId: null,
    context: extracted.context,
    kind: extracted.kind,
    occurredAt: new Date(extracted.occurredAt),
    summary: extracted.summary,
    sourceArtifactIds: [sourceArtifactId],
    extractionRunId: runId,
    confidence: extracted.overallConfidence,
    fieldConfidence: { ...extracted.fieldConfidence },
    participants: extracted.participants.map((p) => ({
      stakeholderId: null,
      mentionText: p.mentionText,
      role: p.role,
      sentiment: p.sentiment,
    })),
    objectReferences: extracted.objectReferences.map((r) => ({
      kind: r.kind,
      parcelId: null,
      excerpt: r.excerpt,
    })),
    commitments: [],
    details: { ...extracted.details },
    confirmedBy: null,
    confirmedAt: null,
    createdAt: now,
  };
};

export class InteractionService {
  constructor(private readonly deps: Deps) {}

  /**
   * Persist a batch of draft Interactions emitted by a single extraction run.
   * Idempotent at the level of the run: replaying the same run with the
   * exact same set of extracted interactions returns the same Interaction
   * ids. Re-derivation (a NEW runId) always produces fresh Interaction ids,
   * so existing confirmed records are never touched.
   */
  async createDraftsFromExtraction(args: {
    readonly tenantId: TenantId;
    readonly sourceArtifactId: CaptureArtifactId;
    readonly runId: ExtractionRunId;
    readonly extracted: ReadonlyArray<ExtractedInteraction>;
  }): Promise<ReadonlyArray<InteractionVersion>> {
    const now = this.deps.clock.now();
    const drafts = args.extracted.map((e) =>
      draftFromExtracted({
        tenantId: args.tenantId,
        extracted: e,
        sourceArtifactId: args.sourceArtifactId,
        runId: args.runId,
        now,
      }),
    );
    for (const draft of drafts) {
      await this.deps.interactions.appendVersion(draft);
    }
    return drafts;
  }

  async confirm(args: {
    readonly interactionId: InteractionId;
    readonly actor: UserId;
    readonly expectedVersion: number;
  }): Promise<Result<InteractionVersion, ServiceError>> {
    return this.transition(args.interactionId, args.expectedVersion, args.actor, {
      kind: 'confirm',
    });
  }

  async edit(args: {
    readonly interactionId: InteractionId;
    readonly actor: UserId;
    readonly expectedVersion: number;
    readonly patch: InteractionEditPatch;
  }): Promise<Result<InteractionVersion, ServiceError>> {
    return this.transition(args.interactionId, args.expectedVersion, args.actor, {
      kind: 'edit',
      patch: args.patch,
    });
  }

  async reject(args: {
    readonly interactionId: InteractionId;
    readonly actor: UserId;
    readonly expectedVersion: number;
  }): Promise<Result<InteractionVersion, ServiceError>> {
    return this.transition(args.interactionId, args.expectedVersion, args.actor, {
      kind: 'reject',
    });
  }

  private async transition(
    interactionId: InteractionId,
    expectedVersion: number,
    actor: UserId,
    command:
      | { kind: 'confirm' }
      | { kind: 'reject' }
      | { kind: 'edit'; patch: InteractionEditPatch },
  ): Promise<Result<InteractionVersion, ServiceError>> {
    const key = transitionKey(interactionId, expectedVersion, command.kind, actor);
    const result = await this.deps.idempotency.runOnce(key, async () => {
      const latest = await this.deps.interactions.getLatest(interactionId);
      if (!latest) {
        return { ok: false as const, error: { kind: 'not_found' as const } };
      }
      if (latest.version !== expectedVersion) {
        return {
          ok: false as const,
          error: {
            kind: 'transition' as const,
            cause: { kind: 'not_a_draft' as const, status: latest.status },
          },
        };
      }
      const now = this.deps.clock.now();
      const next = applyTransition(
        latest,
        command.kind === 'edit'
          ? { kind: 'edit', actor, at: now, patch: command.patch }
          : command.kind === 'confirm'
            ? { kind: 'confirm', actor, at: now }
            : { kind: 'reject', actor, at: now },
      );
      if (!next.ok) {
        return {
          ok: false as const,
          error: { kind: 'transition' as const, cause: next.error },
        };
      }
      await this.deps.interactions.appendVersion(next.value);
      return { ok: true as const, value: next.value };
    });
    const outcome = result.outcome;
    return outcome.ok ? ok(outcome.value) : err(outcome.error);
  }
}
