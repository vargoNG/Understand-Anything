import type {
  InteractionStatus,
  InteractionVersion,
  Participant,
  ObjectReference,
  Commitment,
} from '../domain/interaction.js';
import { isTerminal } from '../domain/interaction.js';
import { err, ok, type Result } from '../lib/result.js';
import type { ProjectId, UserId } from '../lib/ids.js';

/**
 * Pure state-machine logic. No I/O, no clocks — the caller injects the
 * current Date for the new version. This module is the single place where
 * "what transitions are legal" lives; the service layer just plumbs.
 */

export type TransitionCommand =
  | { readonly kind: 'confirm'; readonly actor: UserId; readonly at: Date }
  | {
      readonly kind: 'edit';
      readonly actor: UserId;
      readonly at: Date;
      readonly patch: InteractionEditPatch;
    }
  | { readonly kind: 'reject'; readonly actor: UserId; readonly at: Date };

/**
 * The fields an agent is allowed to correct during edit-then-confirm. The
 * shape is deliberately narrow — re-derivation is for everything else, edits
 * are for the human-in-the-loop "this stakeholder is actually Jane, not Joan"
 * corrections.
 */
export interface InteractionEditPatch {
  readonly projectId?: ProjectId | null;
  readonly summary?: string;
  readonly occurredAt?: Date;
  readonly participants?: ReadonlyArray<Participant>;
  readonly objectReferences?: ReadonlyArray<ObjectReference>;
  readonly commitments?: ReadonlyArray<Commitment>;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type TransitionError =
  | { readonly kind: 'terminal_state'; readonly status: InteractionStatus }
  | { readonly kind: 'project_required' }
  | { readonly kind: 'not_a_draft'; readonly status: InteractionStatus };

/**
 * Compute the next version of an Interaction. The current version is the
 * input; the function returns either the next version row to append, or an
 * error describing why the transition is illegal.
 *
 * Crucially, this function NEVER mutates `current` and NEVER produces a row
 * for a confirmed/edited/rejected Interaction. That's how we enforce the
 * "confirmed Interactions are never overwritten" invariant at the type
 * boundary — the only function that produces new InteractionVersion rows
 * refuses to do so once a terminal state has been reached.
 */
export const applyTransition = (
  current: InteractionVersion,
  command: TransitionCommand,
): Result<InteractionVersion, TransitionError> => {
  if (isTerminal(current.status)) {
    return err({ kind: 'terminal_state', status: current.status });
  }

  if (current.status !== 'draft') {
    return err({ kind: 'not_a_draft', status: current.status });
  }

  if (command.kind === 'confirm') {
    if (current.projectId === null) {
      return err({ kind: 'project_required' });
    }
    return ok({
      ...current,
      version: current.version + 1,
      status: 'confirmed',
      confirmedBy: command.actor,
      confirmedAt: command.at,
      createdAt: command.at,
    });
  }

  if (command.kind === 'reject') {
    return ok({
      ...current,
      version: current.version + 1,
      status: 'rejected',
      confirmedBy: command.actor,
      confirmedAt: command.at,
      createdAt: command.at,
    });
  }

  // command.kind === 'edit'
  const patched: InteractionVersion = {
    ...current,
    version: current.version + 1,
    status: 'edited',
    projectId:
      command.patch.projectId === undefined
        ? current.projectId
        : command.patch.projectId,
    summary: command.patch.summary ?? current.summary,
    occurredAt: command.patch.occurredAt ?? current.occurredAt,
    participants: command.patch.participants ?? current.participants,
    objectReferences: command.patch.objectReferences ?? current.objectReferences,
    commitments: command.patch.commitments ?? current.commitments,
    details: command.patch.details ?? current.details,
    confirmedBy: command.actor,
    confirmedAt: command.at,
    createdAt: command.at,
  };
  if (patched.projectId === null) {
    return err({ kind: 'project_required' });
  }
  return ok(patched);
};
