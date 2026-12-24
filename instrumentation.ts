export function register() {
  // Externalized auth packages read the runtime environment, not Next's build constants.
  const origin = process.env.DEMIRAY_AUTH_ORIGIN;
  if (process.env.NEXT_RUNTIME === 'nodejs' && origin) {
    Object.assign(process.env, { NEXTAUTH_URL: origin });
  }
}
