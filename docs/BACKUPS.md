# Local backups

## Create a password-protected backup

1. Open **Data & backup** and choose **Encrypt & export**.
2. Enter a long, unique passphrase of at least 12 characters. Confirm it and choose **Encrypt & export** again.
3. Save the downloaded `metron-backup-YYYY-MM-DD.metron.json` somewhere private. Check that the download finished. Keep the passphrase in a separate safe place. Metron cannot reset or recover it.

The file contains the full workspace. Export pauses timers in the copy only. The current workspace, earlier downloads and any emergency recovery copies remain outside this encryption. Optional Friends sharing settings are separate. Metron does not send the file or password to a server.

The **Local saving & recovery** and **Install & offline access** export shortcuts open the encryption dialog too. If Web Crypto is unavailable, the dialog reports this and prevents export. Encryption failures and cancellations never trigger a plaintext download. To deliberately save a readable copy, choose **Plain JSON** in **Data & backup** and confirm the warning. Emergency conflict and damaged-record recovery files may contain raw data unsuitable for a normal import. These remain unencrypted and require a separate warning and explicit approval.

## Restore

1. Keep the original file. Export current work to a separate file before replacing it. Ensure both devices have accurate clocks.
2. Choose **Import** and select either the protected JSON file or a previous plain JSON backup. Keep the `.metron.json` suffix for protected files, especially files larger than 12 MiB.
3. For an encrypted file, enter its password and choose **Unlock**. If the file cannot be authenticated, check the password and try another intact copy. The current workspace is untouched.
4. Choose **Restore backup** to replace the entire local workspace. Cancelling leaves the workspace intact. Imported timers are paused.

Any recorded completion, answer or goal-session time more than 60 seconds ahead of the import clock blocks the restore. Synchronise device clocks and try again. Future planned dates without such records are accepted. If the workspace changes during the prompt, review your edits and retry.

## File format and checks

Version 1 uses the browser or web view’s Web Crypto implementation. Each file has a random 16-byte salt and a random 12-byte IV. PBKDF2-HMAC-SHA-256 with 600,000 iterations derives a non-extractable AES-256-GCM key. A 128-bit tag authenticates the ciphertext. The additional authenticated data is the exact UTF-8 compact JSON header in field order `format`, `version`, `kdf`, `iterations`, `cipher`. The salt, IV and ciphertext with appended tag use standard padded Base64. File size and format fields are visible. The file contains neither the password nor a separately stored key.

The unencrypted UTF-8 workspace limit is 12 MiB. Protected files with the standard suffix allow for Base64 expansion and a bounded header. Format 1 accepts only the fixed parameter values. Unicode passphrases are encoded as entered. Extra spaces change the password.

Run `node --test tests/backup-crypto.test.js tests/backup-workspace.test.cjs` after installing the project's test dependencies. The pure cryptography tests use real Web Crypto and a separate Node crypto decryption check. Workspace tests use synthetic in-memory files and exercise export, unlock, recovery, cancellation, clock protection and the replacement prompt. Native save and open dialogs require separate platform checks.
