import type {
  CaptureArtifact,
  ProcessingStatus,
} from '../domain/capture-artifact.js';
import type { InteractionVersion } from '../domain/interaction.js';
import {
  type IdempotencyKey,
  type IdempotencyStore,
  type IdempotentResult,
} from '../domain/idempotency.js';
import type {
  CaptureArtifactId,
  InteractionId,
  TenantId,
  UserId,
} from '../lib/ids.js';
import type {
  CaptureArtifactRepository,
  InteractionRepository,
  UserDirectory,
} from './repositories.js';

export class InMemoryUserDirectory implements UserDirectory {
  private readonly byPhone = new Map<string, { userId: UserId; tenantId: TenantId }>();

  register(phone: string, userId: UserId, tenantId: TenantId): void {
    this.byPhone.set(phone, { userId, tenantId });
  }

  async resolveByPhone(
    phone: string,
  ): Promise<{ userId: UserId; tenantId: TenantId } | null> {
    return this.byPhone.get(phone) ?? null;
  }
}

export class InMemoryCaptureArtifactRepository implements CaptureArtifactRepository {
  private readonly rows = new Map<CaptureArtifactId, CaptureArtifact>();

  async insert(artifact: CaptureArtifact): Promise<void> {
    if (this.rows.has(artifact.id)) {
      throw new Error(`CaptureArtifact already exists: ${artifact.id}`);
    }
    this.rows.set(artifact.id, artifact);
  }

  async get(id: CaptureArtifactId): Promise<CaptureArtifact | null> {
    return this.rows.get(id) ?? null;
  }

  async attachTranscript(args: {
    id: CaptureArtifactId;
    transcript: string;
  }): Promise<CaptureArtifact> {
    const existing = this.rows.get(args.id);
    if (!existing) throw new Error(`CaptureArtifact not found: ${args.id}`);
    const next: CaptureArtifact = {
      ...existing,
      transcriptText: args.transcript,
    };
    this.rows.set(args.id, next);
    return next;
  }

  async setProcessingStatus(args: {
    id: CaptureArtifactId;
    status: ProcessingStatus;
  }): Promise<CaptureArtifact> {
    const existing = this.rows.get(args.id);
    if (!existing) throw new Error(`CaptureArtifact not found: ${args.id}`);
    const next: CaptureArtifact = {
      ...existing,
      processingStatus: args.status,
    };
    this.rows.set(args.id, next);
    return next;
  }
}

export class InMemoryInteractionRepository implements InteractionRepository {
  private readonly byId = new Map<InteractionId, InteractionVersion[]>();

  async appendVersion(version: InteractionVersion): Promise<void> {
    const list = this.byId.get(version.id);
    if (!list) {
      if (version.version !== 1) {
        throw new Error(
          `First version for ${version.id} must be 1, got ${version.version}`,
        );
      }
      this.byId.set(version.id, [version]);
      return;
    }
    const latest = list[list.length - 1]!;
    if (version.version !== latest.version + 1) {
      throw new Error(
        `Version conflict for ${version.id}: expected ${latest.version + 1}, got ${version.version}`,
      );
    }
    list.push(version);
  }

  async getVersions(id: InteractionId): Promise<ReadonlyArray<InteractionVersion>> {
    return this.byId.get(id) ?? [];
  }

  async getLatest(id: InteractionId): Promise<InteractionVersion | null> {
    const list = this.byId.get(id);
    if (!list || list.length === 0) return null;
    return list[list.length - 1]!;
  }

  async listBySourceArtifact(
    artifactId: CaptureArtifactId,
  ): Promise<ReadonlyArray<InteractionVersion>> {
    const out: InteractionVersion[] = [];
    for (const versions of this.byId.values()) {
      const latest = versions[versions.length - 1]!;
      if (latest.sourceArtifactIds.includes(artifactId)) out.push(latest);
    }
    return out;
  }
}

/**
 * In-memory IdempotencyStore. Uses a Map keyed by IdempotencyKey; the stored
 * value is the JSON-serialized outcome plus a status flag so concurrent
 * callers observe the same result.
 *
 * Production implementations must use a unique constraint (Postgres) or
 * conditional write (DynamoDB) to make this atomic across processes.
 */
export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly outcomes = new Map<IdempotencyKey, unknown>();
  private readonly inflight = new Map<IdempotencyKey, Promise<unknown>>();

  async runOnce<T>(
    key: IdempotencyKey,
    work: () => Promise<T>,
  ): Promise<IdempotentResult<T>> {
    if (this.outcomes.has(key)) {
      return { kind: 'replayed', outcome: this.outcomes.get(key) as T };
    }
    const inflight = this.inflight.get(key);
    if (inflight) {
      const outcome = (await inflight) as T;
      return { kind: 'replayed', outcome };
    }
    const promise = (async () => work())();
    this.inflight.set(key, promise);
    try {
      const outcome = await promise;
      this.outcomes.set(key, outcome);
      return { kind: 'executed', outcome };
    } finally {
      this.inflight.delete(key);
    }
  }
}
