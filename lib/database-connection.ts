import { setTimeout } from 'node:timers/promises';
import { Prisma } from '@prisma/client';

const temporaryConnectionCodes = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037']);

export function getRuntimeDatabaseUrl(value: string | undefined): string | undefined {
  if (!value) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname.endsWith('.neon.tech') || url.searchParams.has('connect_timeout')) return value;
  url.searchParams.set('connect_timeout', '15');
  return url.toString();
}

export function getTemporaryDatabaseErrorKind(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return temporaryConnectionCodes.has(error.code) ? error.code : null;
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    if (error.errorCode) {
      return temporaryConnectionCodes.has(error.errorCode) ? error.errorCode : null;
    }
    // Prisma 5 can omit errorCode when the initial connection is unreachable.
    if (error.message.includes("Can't reach database server at")) return 'UNREACHABLE';
  }
  return null;
}

export async function retryDatabaseRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const kind = getTemporaryDatabaseErrorKind(error);
    if (!kind) throw error;
    console.warn('[root-layout] Temporary database connection failure; retrying locale read once.', { kind });
    await setTimeout(250);
    return read();
  }
}
