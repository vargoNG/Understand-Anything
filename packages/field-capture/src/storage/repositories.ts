import type {
  CaptureArtifact,
  ProcessingStatus,
} from '../domain/capture-artifact.js';
import type { InteractionVersion } from '../domain/interaction.js';
import type {
  CaptureArtifactId,
  InteractionId,
  TenantId,
  UserId,
} from '../lib/ids.js';

/**
 * Look up a user by their phone number (E.164). v0 ships an in-memory
 * implementation; production binds this to the existing user/tenant directory.
 */
export interface UserDirectory {
  resolveByPhone(phone: string): Promise<{
    readonly userId: UserId;
    readonly tenantId: TenantId;
  } | null>;
}

/**
 * CaptureArtifact persistence.
 *
 * The repository enforces the immutability invariant: only `transcriptText`
 * and `processingStatus` can change post-insert. Implementations MUST reject
 * any other mutation.
 */
export interface CaptureArtifactRepository {
  insert(artifact: CaptureArtifact): Promise<void>;
  get(id: CaptureArtifactId): Promise<CaptureArtifact | null>;
  attachTranscript(args: {
    readonly id: CaptureArtifactId;
    readonly transcript: string;
  }): Promise<CaptureArtifact>;
  setProcessingStatus(args: {
    readonly id: CaptureArtifactId;
    readonly status: ProcessingStatus;
  }): Promise<CaptureArtifact>;
}

/**
 * Interaction persistence. Append-only — there is no `update` method by
 * design. Every state transition writes a new `InteractionVersion`. The
 * current state of an Interaction is the highest-version row.
 */
export interface InteractionRepository {
  appendVersion(version: InteractionVersion): Promise<void>;
  getVersions(id: InteractionId): Promise<ReadonlyArray<InteractionVersion>>;
  getLatest(id: InteractionId): Promise<InteractionVersion | null>;
  listBySourceArtifact(
    artifactId: CaptureArtifactId,
  ): Promise<ReadonlyArray<InteractionVersion>>;
}
