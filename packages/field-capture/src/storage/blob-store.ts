/**
 * Blob storage abstraction. Production target is Azure Blob (per the handoff PDF),
 * but the choice is open (#4 in the PDF's "Open decisions") and v0 ships only
 * with an in-memory fake.
 *
 * Identifiers are opaque URLs/URIs — implementations decide the scheme
 * (azure://, s3://, file://, memory://). The handler returns whatever the
 * implementation produced; we never parse it ourselves.
 */
export interface BlobStore {
  put(args: {
    readonly tenantId: string;
    readonly contentType: string;
    readonly body: Uint8Array;
    readonly suggestedName?: string;
  }): Promise<{ readonly url: string; readonly bytes: number }>;

  get(url: string): Promise<{ readonly body: Uint8Array; readonly contentType: string }>;
}

export class InMemoryBlobStore implements BlobStore {
  private readonly objects = new Map<string, { body: Uint8Array; contentType: string }>();
  private counter = 0;

  async put(args: {
    tenantId: string;
    contentType: string;
    body: Uint8Array;
    suggestedName?: string;
  }): Promise<{ url: string; bytes: number }> {
    this.counter += 1;
    const name = args.suggestedName ?? `blob-${this.counter}`;
    const url = `memory://${args.tenantId}/${this.counter}/${name}`;
    this.objects.set(url, {
      body: new Uint8Array(args.body),
      contentType: args.contentType,
    });
    return { url, bytes: args.body.byteLength };
  }

  async get(url: string): Promise<{ body: Uint8Array; contentType: string }> {
    const obj = this.objects.get(url);
    if (!obj) throw new Error(`Blob not found: ${url}`);
    return { body: new Uint8Array(obj.body), contentType: obj.contentType };
  }
}
