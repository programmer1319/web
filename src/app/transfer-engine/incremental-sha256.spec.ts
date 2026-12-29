import { IncrementalSha256, sha256Hex } from './incremental-sha256';

describe('IncrementalSha256', () => {
  it('matches NIST FIPS 180-4 test vectors across empty, single-shot, and multi-slice streams', () => {
    const encoder = new TextEncoder();

    // Empty string
    expect(sha256Hex(new Uint8Array(0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );

    // "abc"
    expect(sha256Hex(encoder.encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );

    // Multi-block incremental update ("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")
    const msg = 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq';
    const hasher = new IncrementalSha256();
    for (let i = 0; i < msg.length; i += 7) {
      hasher.update(encoder.encode(msg.slice(i, i + 7)));
    }
    expect(hasher.digestHex()).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });
});
