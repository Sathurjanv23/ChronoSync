import { Prisma } from '@prisma/client';

/**
 * Acquires a transaction-scoped row-level lock (`FOR UPDATE`) on the target
 * Employee row. All attendance mutations and Stage 05 correction approvals
 * must acquire this lock first to serialize per-employee state transitions
 * and prevent deadlocks.
 */
export async function acquireEmployeeLock(
  tx: Prisma.TransactionClient,
  employeeId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT id FROM "Employee" WHERE id = ${employeeId}::uuid FOR UPDATE`;
}
