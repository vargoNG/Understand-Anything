import { z } from 'zod';
import type { CaptureArtifact } from './capture-artifact.js';
import type {
  ExtractionRunId,
  ParcelId,
  ProjectId,
  StakeholderId,
  TenantId,
} from '../lib/ids.js';

/**
 * Buckie extraction contract.
 *
 * The contract is locked here even though the prompt is not. Prompts will
 * iterate freely; this schema is the stable boundary between the extraction
 * service and the rest of the pipeline. Any change here is a breaking change
 * for downstream consumers (Interaction service, audit log, training data).
 */

export const InteractionContextSchema = z.enum([
  'land',
  'permitting',
  'community',
  'epc',
]);

export const InteractionKindSchema = z.enum([
  'meeting',
  'call',
  'text_exchange',
  'drive_by',
  'hearing',
  'observation',
]);

export const ParticipantRoleSchema = z.enum([
  'host',
  'attendee',
  'absent_referenced',
]);

export const SentimentSchema = z.enum([
  'interested',
  'undecided',
  'opposed',
  'hostile',
  'supportive',
]);

export const ConfidenceSchema = z.number().min(0).max(1);

const CandidateMatchSchema = <T extends z.ZodTypeAny>(idSchema: T) =>
  z.object({
    id: idSchema,
    confidence: ConfidenceSchema,
  });

export const ExtractedParticipantSchema = z.object({
  mentionText: z.string().min(1),
  candidates: z.array(CandidateMatchSchema(z.string())).default([]),
  role: ParticipantRoleSchema,
  sentiment: SentimentSchema.nullable(),
  confidence: ConfidenceSchema,
});

export const ExtractedObjectReferenceSchema = z.object({
  kind: z.enum(['about', 'observed', 'committed_to', 'conflict_with']),
  mentionText: z.string().min(1),
  candidates: z.array(CandidateMatchSchema(z.string())).default([]),
  excerpt: z.string(),
  confidence: ConfidenceSchema,
});

export const ExtractedCommitmentSchema = z.object({
  ownerType: z.enum(['user', 'stakeholder']),
  ownerMentionText: z.string(),
  ownerCandidateId: z.string().nullable(),
  description: z.string().min(1),
  dueDate: z.string().datetime().nullable(),
  confidence: ConfidenceSchema,
});

export const ExtractedInteractionSchema = z.object({
  context: InteractionContextSchema,
  kind: InteractionKindSchema,
  occurredAt: z.string().datetime(),
  summary: z.string().min(1),

  projectCandidate: CandidateMatchSchema(z.string()).nullable(),
  participants: z.array(ExtractedParticipantSchema).default([]),
  objectReferences: z.array(ExtractedObjectReferenceSchema).default([]),
  commitments: z.array(ExtractedCommitmentSchema).default([]),

  details: z.record(z.string(), z.unknown()).default({}),

  overallConfidence: ConfidenceSchema,
  fieldConfidence: z.record(z.string(), ConfidenceSchema).default({}),
});

export const MentionedEntitySchema = z.object({
  mentionText: z.string().min(1),
  entityKind: z.enum(['stakeholder', 'parcel', 'project', 'organization']),
  candidates: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        confidence: ConfidenceSchema,
      }),
    )
    .default([]),
  resolutionStatus: z.enum(['unresolved', 'auto_resolved', 'needs_human']),
});

export const ExtractionTraceSchema = z.object({
  model: z.string(),
  promptVersion: z.string(),
  latencyMs: z.number().int().nonnegative(),
  tokensIn: z.number().int().nonnegative().nullable(),
  tokensOut: z.number().int().nonnegative().nullable(),
  rawResponseRef: z.string().nullable(),
});

export const ExtractionOutputSchema = z.object({
  interactions: z.array(ExtractedInteractionSchema),
  mentionedEntities: z.array(MentionedEntitySchema).default([]),
  trace: ExtractionTraceSchema,
});

export type ExtractedInteraction = z.infer<typeof ExtractedInteractionSchema>;
export type ExtractedParticipant = z.infer<typeof ExtractedParticipantSchema>;
export type ExtractedObjectReference = z.infer<typeof ExtractedObjectReferenceSchema>;
export type ExtractedCommitment = z.infer<typeof ExtractedCommitmentSchema>;
export type MentionedEntity = z.infer<typeof MentionedEntitySchema>;
export type ExtractionTrace = z.infer<typeof ExtractionTraceSchema>;
export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;

export interface TenantContext {
  readonly tenantId: TenantId;
  readonly activeProjects: ReadonlyArray<{
    readonly id: ProjectId;
    readonly name: string;
    readonly aliases: ReadonlyArray<string>;
  }>;
  readonly recentStakeholders: ReadonlyArray<{
    readonly id: StakeholderId;
    readonly displayName: string;
    readonly projectIds: ReadonlyArray<ProjectId>;
    readonly lastInteractionAt: Date | null;
  }>;
  readonly parcelOntology: ReadonlyArray<{
    readonly id: ParcelId;
    readonly label: string;
    readonly projectId: ProjectId | null;
  }>;
  readonly priorInteractionSummariesForSender: ReadonlyArray<{
    readonly interactionId: string;
    readonly occurredAt: Date;
    readonly summary: string;
  }>;
}

export interface ExtractionInput {
  readonly artifact: CaptureArtifact;
  readonly runId: ExtractionRunId;
  readonly tenantContext: TenantContext;
}

/**
 * The Buckie extraction interface. v0 ships with a StubExtractor that returns
 * an empty result. Real implementations live elsewhere and only need to honor
 * this contract.
 */
export interface Buckie {
  extract(input: ExtractionInput): Promise<ExtractionOutput>;
}
