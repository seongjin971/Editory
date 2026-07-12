export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 72;
export const MAX_PASSWORD_UTF8_BYTES = 72;
export const MAX_EMAIL_LENGTH = 254;
export const MIN_INVITE_CODE_LENGTH = 16;
export const MAX_INVITE_CODE_LENGTH = 256;
export const MAX_AUTH_NEXT_PATH_LENGTH = 2_048;

export function isAcceptablePassword(password: string) {
  return (
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH &&
    new TextEncoder().encode(password).length <= MAX_PASSWORD_UTF8_BYTES
  );
}
