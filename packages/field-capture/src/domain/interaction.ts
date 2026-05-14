import type {
  CaptureArtifactId,
  CommitmentId,
  ExtractionRunId,
  InteractionId,
  ParcelId,
  ProjectId,
  StakeholderId,
  TenantId,
  UserId,
} from '../lib/ids.js';

export type InteractionContext = 'land' | 'permitting' | 'community' | 'epc';

export type InteractionKind =
  | 'meeting'
  | 'call'
  | 'text_exchange'
  | 'drive_by'
  | 'hearing'
  | 'observation';

export type InteractionStatus = 'draft' | 'confirmed' | 'edited' | 'rejected';

export const TERMINAL_STATUSES: ReadonlySet<InteractionStatus> = new Set([
  'confirmed',
  'edited',
  'rejected',
]);

export const isTerminal = (s: InteractionStatus): boolean => TERMINAL_STATUSES.has(s);

export type ParticipantRole = 'host' | 'attendee' | 'absent_referenced';
export type ParticipantSentiment =
  | 'interested'
  | 'undecided'
  | 'opposed'
  | 'hostile'
  | 'supportive';

export interface Participant {
  readonly stakeholderId: StakeholderId | null;
  readonly mentionText: string;
  readonly role: ParticipantRole;
  readonly sentiment: ParticipantSentiment | null;
}

export type ObjectReferenceKind =
  | 'about'
  | 'observed'
  | 'committed_to'
  | 'conflict_with';

export interface ObjectReference {
  readonly kind: ObjectReferenceKind;
  readonly parcelId: ParcelId | null;
  readonly excerpt: string;
}

export interface Commitment {
  readonly id: CommitmentId;
  readonly ownerType: 'user' | 'stakeholder';
  readonly ownerId: string;
  readonly description: string;
  readonly dueDate: Date | null;
  readonly status: 'open' | 'satisfied' | 'cancelled';
}

/**
 * A single immutable version of an Interaction. Each state transition writes a
 * new row keyed by (id, version). The latest version is the current state.
 *
 * Re-derivation (re-running extraction on the same source artifact) creates
 * new Interaction rows with new ids — it never mutates existing ones. This is
 * the on-disk guarantee that confirmed Interactions are never overwritten.
 */
export interface InteractionVersion {
  readonly id: InteractionId;
  readonly tenantId: TenantId;
  readonly version: number;
  readonly status: InteractionStatus;

  readonly projectId: ProjectId | null;
  readonly context: InteractionContext;
  readonly kind: InteractionKind;
  readonly occurredAt: Date;
  readonly summary: string;

  readonly sourceArtifactIds: ReadonlyArray<CaptureArtifactId>;
  readonly extractionRunId: ExtractionRunId | null;

  readonly confidence: number;
  readonly fieldConfidence: Readonly<Record<string, number>>;

  readonly participants: ReadonlyArray<Participant>;
  readonly objectReferences: ReadonlyArray<ObjectReference>;
  readonly commitments: ReadonlyArray<Commitment>;
  readonly details: Readonly<Record<string, unknown>>;

  readonly confirmedBy: UserId | null;
  readonly confirmedAt: Date | null;

  readonly createdAt: Date;
}

export const latestVersion = (
  versions: ReadonlyArray<InteractionVersion>,
): InteractionVersion | null => {
  if (versions.length === 0) return null;
  return versions.reduce((acc, v) => (v.version > acc.version ? v : acc));
};
