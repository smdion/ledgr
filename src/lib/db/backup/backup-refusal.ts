/** A restore or import refused for the backup's version or a value in it, before
 *  anything is written. Its message names what is wrong and says what to do. */
export class BackupRefusal extends Error {}

/** Where the rows come from: a stored version, or an uploaded backup file. */
export type BackupSource = "restore" | "import";
