/**
 * Copies product documents from an old Firebase project to the project
 * configured in firebase-applet-config.json (destination).
 *
 * Usage:
 *   npm run firebase:copy -- --from <path-to-old-firebase-config.json> [--overwrite]
 *
 * - Without --overwrite, existing destination documents are left untouched and
 *   only missing products are created.
 * - With --overwrite, destination documents are replaced with the source data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { deleteApp, initializeApp } from 'firebase/app';
import { collection, doc, getDocs, getFirestore, setDoc } from 'firebase/firestore';
import { formatProbeFailure, probeFirestoreDatabase } from './firebaseProbe';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.resolve(ROOT, '.env'), quiet: true });

const DEST_CONFIG_PATH = path.resolve(ROOT, 'firebase-applet-config.json');

function readArg(name: string): string | null {
  const args = process.argv.slice(2);
  const index = args.indexOf(name);
  if (index === -1) return null;
  return args[index + 1] || null;
}

async function main(): Promise<number> {
  const fromPath = readArg('--from');
  const overwrite = process.argv.includes('--overwrite');
  if (!fromPath) {
    throw new Error('Missing --from <path-to-source-firebase-config.json>.');
  }
  const sourceConfig = JSON.parse(fs.readFileSync(path.resolve(ROOT, fromPath), 'utf-8'));
  const destConfig = JSON.parse(fs.readFileSync(DEST_CONFIG_PATH, 'utf-8'));
  const sourceDbId = sourceConfig.firestoreDatabaseId || '(default)';
  const destDbId = destConfig.firestoreDatabaseId || '(default)';

  console.log(`Source      : ${sourceConfig.projectId} / ${sourceDbId}`);
  console.log(`Destination : ${destConfig.projectId} / ${destDbId}`);
  if (sourceConfig.projectId === destConfig.projectId && sourceDbId === destDbId) {
    throw new Error('Source and destination are the same Firebase project/database.');
  }

  // Destination must be reachable via REST first: the Web SDK silently returns
  // an empty result when the database does not exist.
  const destProbe = await probeFirestoreDatabase(destConfig.projectId, destConfig.apiKey, destDbId);
  if (!destProbe.ok) {
    console.error(formatProbeFailure('Destination Firestore', destConfig.projectId, destDbId, destProbe));
    return 1;
  }

  // Some API keys block REST list while the Web SDK channel still works, so a
  // failed source probe is only a warning; the SDK read below is authoritative.
  const sourceProbe = await probeFirestoreDatabase(
    sourceConfig.projectId,
    sourceConfig.apiKey,
    sourceDbId
  );
  if (!sourceProbe.ok) {
    console.warn(
      `Source REST probe failed (${sourceProbe.status}: ${sourceProbe.message}); falling back to SDK read.`
    );
  }

  const sourceApp = initializeApp(sourceConfig, `firebase-copy-source-${Date.now()}`);
  const destApp = initializeApp(destConfig, `firebase-copy-dest-${Date.now()}`);
  const sourceDb = getFirestore(sourceApp, sourceDbId);
  const destDb = getFirestore(destApp, destDbId);

  try {
    const sourceSnap = await getDocs(collection(sourceDb, 'products'));
    if (sourceSnap.size === 0) {
      console.error('Source project returned 0 products. Check the --from config and source rules.');
      return 1;
    }
    const destSnap = await getDocs(collection(destDb, 'products'));
    const existing = new Set(destSnap.docs.map((d) => d.id));
    console.log(`Source products      : ${sourceSnap.size}`);
    console.log(`Destination products : ${destSnap.size}`);

    let written = 0;
    let skipped = 0;
    for (const sourceDoc of sourceSnap.docs) {
      if (existing.has(sourceDoc.id) && !overwrite) {
        skipped += 1;
        continue;
      }
      try {
        await setDoc(doc(destDb, 'products', sourceDoc.id), sourceDoc.data());
      } catch (error: any) {
        const message = String(error?.message || error);
        console.error(`Write failed for ${sourceDoc.id}: ${message}`);
        if (/permission/i.test(message)) {
          console.error(
            `Destination rules denied the write. In Firebase Console -> project ${destConfig.projectId} -> Firestore -> Rules, temporarily allow read/write on /products, run this again, then restore your rules.`
          );
        }
        return 1;
      }
      written += 1;
      console.log(`  ${existing.has(sourceDoc.id) ? 'updated' : 'created'} ${sourceDoc.id}`);
    }
    console.log(`Done. written=${written} skipped=${skipped}`);
    return 0;
  } finally {
    await deleteApp(sourceApp).catch(() => undefined);
    await deleteApp(destApp).catch(() => undefined);
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: any) => {
    console.error(`Firebase copy failed: ${String(error?.message || error)}`);
    process.exitCode = 1;
  });
