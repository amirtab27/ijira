import { hash, verify } from 'argon2';

// The upper limit stops very long inputs from being used to tie up the hasher.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** N-SEC. argon2id, at the library's defaults: 64 MiB, 3 passes. */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

let dummyHash: Promise<string> | undefined;

/** With no stored hash it still does the work of a real check, so timing doesn't reveal whether an account exists. */
export async function verifyPassword(storedHash: string | null | undefined, password: string): Promise<boolean> {
  if (storedHash) return verify(storedHash, password);
  dummyHash ??= hash('no account has this password');
  await verify(await dummyHash, password);
  return false;
}
