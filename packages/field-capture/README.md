# @neurogrid/field-capture

Backend write-path for the Zero-Friction Field Capture system described in `ZeroFriction_Field_Capture___Vision__Handoff.pdf` (Varun → Saurabh, 2026-05-12).

## v0 scope

Items 1–4 of the PDF's "What to whiteboard first" list:

1. **Twilio SMS-in webhook → idempotent CaptureArtifact ingest.** Framework-agnostic handler; Twilio signature verification; MessageSid is the idempotency key.
2. **Transcription job orchestration.** Pluggable `Transcriber` interface; worker that pulls jobs, calls the transcriber, attaches the transcript to the artifact, and enqueues extraction. Idempotent on retry.
3. **Buckie extraction interface (stub).** Locked Zod contract for input (artifact + tenant context) and output (draft interactions, mentioned entities, trace). Default `StubExtractor` returns an empty result so the rest of the pipeline can be exercised without an LLM.
4. **Interaction draft state machine.** `draft → confirmed | edited | rejected`. Append-only versioning. Confirmed/edited/rejected are terminal. Re-derivation creates new draft Interactions; it never overwrites existing ones — confirmed records are sacred.

**Explicitly out of v0:** review-inbox UI, disambiguation UI, auto-commit thresholding, real Postgres/Redis adapters, real Twilio/Whisper/Buckie clients. Every external dependency is behind an interface with an in-memory fake; production adapters land once PDF open decisions #1–#5 (hosting, Whisper provider, per-tenant numbers, blob storage, PII policy) are resolved.

## Stack choice (Saurabh — override here)

Documented because the handoff said "match the existing event pipeline" but the field-capture pipeline doesn't exist yet. Defaults chosen to match the surrounding monorepo (TS / ESM / Vitest) and to stay dependency-light until infra decisions land:

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript + ESM | Matches `understand-anything-plugin/packages/*` |
| Runtime validation | Zod | Already used in `@understand-anything/core`; locks the Buckie contract |
| Test | Vitest | Monorepo default |
| HTTP | Framework-agnostic handler | Webhook handler is a pure function `(WebhookRequest) → WebhookResponse`. Plug into Fastify / Hono / raw Node `http` at the edge. No web-framework dep in v0. |
| Queue | `JobQueue` interface + in-memory impl | Real impl (BullMQ on Redis, or SQS, or NATS) slots in after infra decision #1. |
| Persistence | Repository interfaces + in-memory impls | Real impl (Postgres + Drizzle recommended) slots in after infra decision #1. |
| Blob storage | `BlobStore` interface + in-memory impl | Real impl (Azure Blob per PDF, or S3) slots in after infra decision #4. |
| Transcription | `Transcriber` interface + echo stub | Real impl (OpenAI Whisper / self-hosted / third-party) slots in after infra decision #2. |
| Extraction | `Buckie` interface + `StubExtractor` | Contract is locked here; prompts live elsewhere. |

If your existing pipeline already has e.g. a different DI shape or queue contract, swap in your repository/queue/blob implementations and the rest of the package is unchanged.

## Key invariants enforced in code

- **Idempotency keys on all writes.** `IdempotencyStore.runOnce(key, work)` is the only way to write a new CaptureArtifact, enqueue/complete a transcription job, run an extraction, or transition an Interaction. Retries with the same key are observed and return the original outcome.
- **CaptureArtifact raw payload is immutable.** Only `transcriptText` and `processingStatus` can be updated post-insert; the repository API rejects everything else.
- **Interaction history is append-only.** Each state transition writes a new row keyed by `(interactionId, version)`. Confirmed/edited/rejected are terminal — the state machine rejects further transitions.
- **Confirmed Interactions are never overwritten by re-derivation.** Extraction only inserts new Interaction rows. There is no API to mutate an existing Interaction's fields; corrections go through `edit` which writes a new version of a *draft*, not of a confirmed record.

## Architecture

```
Twilio SMS
  │
  ▼  (HTTP, signature-verified)
ingestSms()                                  [src/ingest/ingest-handler.ts]
  │  idempotency: twilio:{MessageSid}
  ├─► CaptureArtifactRepository.insert()
  ├─► BlobStore.put() (voice MMS only)
  └─► JobQueue.enqueue('transcribe' | 'extract')
                  │
                  ▼
            Transcription worker                 [src/transcription/worker.ts]
              │  idempotency: transcribe:{artifactId}
              ├─► Transcriber.transcribe()
              ├─► CaptureArtifactRepository.attachTranscript()
              └─► JobQueue.enqueue('extract')
                              │
                              ▼
                        Extraction worker         [src/extraction/worker.ts]
                          │  idempotency: extract:{artifactId}:{runId}
                          ├─► Buckie.extract()
                          └─► InteractionService.createDraftsFromExtraction()
                                          │
                                          ▼
                                    Interaction state machine
                                                            [src/interactions/state-machine.ts]
                                          draft ─► confirmed / edited / rejected
                                          (append-only, versioned)
```

## Layout

```
src/
  lib/            ids, clock, result
  domain/         CaptureArtifact, Interaction, Buckie contract, idempotency
  storage/        Repository + BlobStore interfaces + in-memory impls
  queue/          JobQueue interface + in-memory impl
  interactions/   State machine + service
  ingest/         Twilio signature, webhook handler, ingest handler
  transcription/  Transcriber interface + worker
  extraction/     Buckie stub + worker
  wire.ts         Composition root (DI helper for tests/dev)
  index.ts        Public exports
test/             Vitest tests
```

## Running

```bash
pnpm install
pnpm --filter @neurogrid/field-capture build
pnpm --filter @neurogrid/field-capture test
```
