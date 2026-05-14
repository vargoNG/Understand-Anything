import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Twilio's webhook signature scheme:
 *   1. Concatenate the full URL (scheme + host + path + query) with the
 *      sorted form parameters as `key + value` pairs.
 *   2. HMAC-SHA1 with the account auth token.
 *   3. Base64-encode the digest.
 *   4. Compare against the X-Twilio-Signature header in constant time.
 *
 * Spec: https://www.twilio.com/docs/usage/security#validating-requests
 */
export const computeTwilioSignature = (args: {
  readonly authToken: string;
  readonly fullUrl: string;
  readonly params: Readonly<Record<string, string>>;
}): string => {
  const sortedKeys = Object.keys(args.params).sort();
  let payload = args.fullUrl;
  for (const k of sortedKeys) {
    payload += k;
    payload += args.params[k] ?? '';
  }
  const hmac = createHmac('sha1', args.authToken);
  hmac.update(payload, 'utf8');
  return hmac.digest('base64');
};

export const verifyTwilioSignature = (args: {
  readonly authToken: string;
  readonly fullUrl: string;
  readonly params: Readonly<Record<string, string>>;
  readonly signature: string;
}): boolean => {
  const expected = computeTwilioSignature({
    authToken: args.authToken,
    fullUrl: args.fullUrl,
    params: args.params,
  });
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(args.signature, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};
