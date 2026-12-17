/**
 * Checks that the Firebase config in firebase-applet-config.json points to a
 * reachable Cloud Firestore database and reports how many products it has.
 *
 * Usage:
 *   npm run firebase:check
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { deleteApp, initializeApp } from 'firebase/app';
import { collection, getDocs, getFirestore } from 'firebase/firestore';
import { formatProbeFailure, probeFirestoreDatabase } from './firebaseProbe';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.resolve(ROOT, '.env'), quiet: true });

const configPath = process.env.BOTS_FIREBASE_CONFIG
  ? path.resolve(ROOT, process.env.BOTS_FIREBASE_CONFIG)
  : path.resolve(ROOT, 'firebase-applet-config.json');

async function main(): Promise<number> {
  const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  const databaseId = cfg.firestoreDatabaseId || '(default)';
  console.log(`Config file : ${configPath}`);
  console.log(`Project ID  : ${cfg.projectId || '(missing)'}`);
  console.log(`Database ID : ${databaseId}`);

  if (!cfg.projectId || !cfg.apiKey) {
    console.error('firebase-applet-config.json is missing projectId or apiKey.');
    return 1;
  }

  const probe = await probeFirestoreDatabase(cfg.projectId, cfg.apiKey, databaseId);
  if (!probe.ok) {
    console.error(formatProbeFailure('Firestore', cfg.projectId, databaseId, probe));
    return 1;
  }
  console.log('Connection  : OK');

  const app = initializeApp(cfg, `firebase-check-${Date.now()}`);
  const db = getFirestore(app, databaseId);
  try {
    const snapshot = await getDocs(collection(db, 'products'));
    console.log(`products    : ${snapshot.size} document(s)`);
    if (snapshot.size > 0) {
      console.log(`sample ids  : ${snapshot.docs.slice(0, 3).map((d) => d.id).join(', ')}`);
    }
    return 0;
  } finally {
    await deleteApp(app).catch(() => undefined);
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: any) => {
    console.error(`Firebase check failed: ${String(error?.message || error)}`);
    process.exitCode = 1;
  });
