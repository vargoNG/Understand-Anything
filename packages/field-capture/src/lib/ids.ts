import { randomUUID } from 'node:crypto';

declare const idBrand: unique symbol;
type Brand<T, B extends string> = T & { readonly [idBrand]: B };

export type CaptureArtifactId = Brand<string, 'CaptureArtifactId'>;
export type InteractionId = Brand<string, 'InteractionId'>;
export type ExtractionRunId = Brand<string, 'ExtractionRunId'>;
export type UserId = Brand<string, 'UserId'>;
export type TenantId = Brand<string, 'TenantId'>;
export type ProjectId = Brand<string, 'ProjectId'>;
export type StakeholderId = Brand<string, 'StakeholderId'>;
export type ParcelId = Brand<string, 'ParcelId'>;
export type CommitmentId = Brand<string, 'CommitmentId'>;

export const newCaptureArtifactId = (): CaptureArtifactId =>
  randomUUID() as CaptureArtifactId;
export const newInteractionId = (): InteractionId =>
  randomUUID() as InteractionId;
export const newExtractionRunId = (): ExtractionRunId =>
  randomUUID() as ExtractionRunId;
export const newCommitmentId = (): CommitmentId =>
  randomUUID() as CommitmentId;

export const asCaptureArtifactId = (s: string): CaptureArtifactId => s as CaptureArtifactId;
export const asInteractionId = (s: string): InteractionId => s as InteractionId;
export const asUserId = (s: string): UserId => s as UserId;
export const asTenantId = (s: string): TenantId => s as TenantId;
export const asProjectId = (s: string): ProjectId => s as ProjectId;
export const asStakeholderId = (s: string): StakeholderId => s as StakeholderId;
export const asParcelId = (s: string): ParcelId => s as ParcelId;
