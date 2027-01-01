import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const DATABASE_NAME = 'foodlance.db';
const KEY_ALIAS = 'foodlance.db.key.v1';
const SCHEMA_VERSION = 5;

/** Thrown when the app binary was built without SQLCipher: we refuse to store data in clear. */
export class EncryptionUnavailableError extends Error {
  constructor() {
    super('SQLCipher is not available in this build; refusing to open an unencrypted database.');
    this.name = 'EncryptionUnavailableError';
  }
}

/**
 * Returns the 256-bit database key, creating it on first launch. The key lives in the
 * Android Keystore / iOS Keychain, is readable only while the device is unlocked, and
 * never leaves this device (no backup, no migration to a new phone).
 */
async function getOrCreateKeyHex(): Promise<string> {
  const options: SecureStore.SecureStoreOptions = {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  };
  const existing = await SecureStore.getItemAsync(KEY_ALIAS, options);
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;

  const bytes = await getRandomBytesAsync(32);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_ALIAS, hex, options);
  return hex;
}

/** Opens the database and applies the key; throws if the key does not match the file. */
async function openWithKey(keyHex: string): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  try {
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (cipher == null) throw new EncryptionUnavailableError();

    // Raw-key form: the hex is validated above, so interpolation is safe here.
    // PRAGMA statements do not accept bound parameters.
    await db.execAsync(`PRAGMA key = "x'${keyHex}'"`);
    // The first real read fails with "file is not a database" when the key is wrong.
    await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
    return db;
  } catch (error) {
    await db.closeAsync().catch(() => undefined);
    throw error;
  }
}

async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database schema v${version} is newer than this app (v${SCHEMA_VERSION}).`);
  }
  if (version === SCHEMA_VERSION) return;

  await db.withTransactionAsync(async () => {
    if (version < 1) {
      await db.execAsync(`
        CREATE TABLE dishes (
          id        TEXT    PRIMARY KEY NOT NULL,
          meal      TEXT    NOT NULL CHECK (meal IN ('colazione','spuntino','pranzo','merenda','cena')),
          name      TEXT    NOT NULL,
          kcal_min  INTEGER NOT NULL CHECK (kcal_min >= 0),
          kcal_max  INTEGER NOT NULL CHECK (kcal_max >= kcal_min),
          eaten_at  INTEGER NOT NULL
        );
        CREATE INDEX dishes_eaten_at ON dishes (eaten_at);
      `);
    }
    if (version < 2) {
      // "Before" snapshot for the before/after reconciliation (design doc §6): the
      // estimate of the whole plate served. NULL for dishes logged before v2.
      // reconciled_at is set once the leftovers have been accounted for.
      await db.execAsync(`
        ALTER TABLE dishes ADD COLUMN served_min INTEGER CHECK (served_min >= 0);
        ALTER TABLE dishes ADD COLUMN served_max INTEGER CHECK (served_max >= served_min);
        ALTER TABLE dishes ADD COLUMN reconciled_at INTEGER;
      `);
    }
    if (version < 3) {
      // User preferences (Figma 08). Values are JSON-encoded.
      await db.execAsync(`
        CREATE TABLE settings (
          key   TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
    }
    if (version < 4) {
      // Weekly weigh-ins for the weight goal (guide phase 2): one per local day.
      await db.execAsync(`
        CREATE TABLE weigh_ins (
          day TEXT PRIMARY KEY NOT NULL,
          kg  REAL NOT NULL CHECK (kg > 0)
        );
      `);
    }
    if (version < 5) {
      // Admin sign-in session (admin plan phase 4), only for the admin's own phone.
      // Kept apart from settings so it never ends up in the settings object.
      await db.execAsync(`
        CREATE TABLE auth_storage (
          key   TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
    }
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

/** SQLITE_NOTADB: what SQLCipher reports when the key does not decrypt the file. */
function isWrongKeyError(error: unknown): boolean {
  return error instanceof Error && /file is not a database|SQLITE_NOTADB/i.test(error.message);
}

let opening: Promise<SQLiteDatabase> | null = null;

/**
 * Shared, lazily opened connection to the encrypted on-device database.
 *
 * If the stored key cannot decrypt the file (e.g. the file came back from a device
 * backup but the key, which never leaves the device, did not), the unreadable file is
 * discarded and a fresh database is created: without the key the data is lost anyway.
 */
export function getDatabase(): Promise<SQLiteDatabase> {
  opening ??= (async () => {
    const keyHex = await getOrCreateKeyHex();
    let db: SQLiteDatabase;
    try {
      db = await openWithKey(keyHex);
    } catch (error) {
      // Only a wrong key justifies discarding the file; any other error is rethrown
      // so that transient failures never wipe the user's data.
      if (!isWrongKeyError(error)) throw error;
      await deleteDatabaseAsync(DATABASE_NAME);
      db = await openWithKey(keyHex);
    }
    await migrate(db);
    return db;
  })().catch((error: unknown) => {
    // Allow a later retry instead of caching the failure forever.
    opening = null;
    throw error;
  });
  return opening;
}

/**
 * "Cancella i miei dati": closes the connection, deletes the database file and the
 * key. Nothing logged by the user survives; the next getDatabase() starts from an
 * empty database with a new key.
 */
export async function eraseAllData(): Promise<void> {
  const current = opening;
  opening = null;
  if (current) {
    const db = await current.catch(() => null);
    await db?.closeAsync().catch(() => undefined);
  }
  await deleteDatabaseAsync(DATABASE_NAME).catch((error: unknown) => {
    // A missing file is fine (nothing was ever saved); anything else must surface.
    if (!(error instanceof Error && /not found|does not exist|no such file/i.test(error.message))) throw error;
  });
  await SecureStore.deleteItemAsync(KEY_ALIAS, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}
