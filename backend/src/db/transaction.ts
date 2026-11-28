import { getDb } from './index.ts';

export type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Objek yang bisa menjalankan query: koneksi biasa atau transaksi yang sedang berjalan. */
export type DbExecutor = Db | Tx;

export type TransactionRunner = <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;

/**
 * Menjalankan beberapa query dalam SATU transaksi.
 *
 * Kalau callback melempar error, semua perubahan di-rollback. Dipakai supaya
 * mutasi data dan catatan audit-nya di-commit bersama atau batal bersama.
 */
export const withTransaction: TransactionRunner = async (work) => {
  const db = await getDb();
  return db.transaction(work);
};
