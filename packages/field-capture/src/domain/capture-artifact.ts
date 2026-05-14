import type {
  CaptureArtifactId,
  TenantId,
  UserId,
} from '../lib/ids.js';

export type CaptureArtifactKind =
  | 'sms_text'
  | 'sms_voice_memo'
  | 'hotline_call'
  | 'email_forward';

export type ProcessingStatus =
  | 'received'
  | 'transcribing'
  | 'extracting'
  | 'extracted'
  | 'failed';

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

/**
 * Raw, append-only capture artifact. The raw payload (rawText, rawPayloadUrl,
 * senderPhone, capturedAt, geoAtCapture, rawMetadata, kind, senderUserId) is
 * immutable after insert. Only transcriptText and processingStatus may change
 * post-insert, and only through the narrow update operations on the repository.
 */
export interface CaptureArtifact {
  readonly id: CaptureArtifactId;
  readonly tenantId: TenantId;
  readonly kind: CaptureArtifactKind;
  readonly senderUserId: UserId | null;
  readonly senderPhone: string;
  readonly rawPayloadUrl: string | null;
  readonly rawText: string | null;
  readonly transcriptText: string | null;
  readonly processingStatus: ProcessingStatus;
  readonly capturedAt: Date;
  readonly geoAtCapture: GeoPoint | null;
  readonly rawMetadata: Readonly<Record<string, unknown>>;
}

export const requiresTranscription = (a: CaptureArtifact): boolean =>
  (a.kind === 'sms_voice_memo' || a.kind === 'hotline_call') &&
  a.transcriptText === null;

export const isReadyForExtraction = (a: CaptureArtifact): boolean => {
  if (a.kind === 'sms_text' || a.kind === 'email_forward') {
    return a.rawText !== null && a.rawText.length > 0;
  }
  return a.transcriptText !== null && a.transcriptText.length > 0;
};
