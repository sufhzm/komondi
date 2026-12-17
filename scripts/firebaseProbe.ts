/**
 * Small REST helper used by the Firebase scripts: the Firestore Web SDK hides
 * backend errors such as "database does not exist" behind an empty result in
 * offline mode, so we probe the REST API first to get the real status.
 */
export interface DatabaseProbe {
  ok: boolean;
  status: number;
  message: string;
  sampleIds?: string[];
}

export async function probeFirestoreDatabase(
  projectId: string,
  apiKey: string,
  databaseId: string,
  collectionName = 'products'
): Promise<DatabaseProbe> {
  const dbPath = encodeURIComponent(databaseId || '(default)');
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/${dbPath}/documents/${encodeURIComponent(collectionName)}` +
    `?pageSize=1&key=${encodeURIComponent(apiKey)}`;
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error: any) {
    return { ok: false, status: 0, message: `Network error: ${error?.message || error}` };
  }
  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = JSON.parse(text || '{}');
  } catch {
    // keep raw text below
  }
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      message: parsed?.error?.message || text.slice(0, 400) || response.statusText,
    };
  }
  const ids = Array.isArray(parsed?.documents)
    ? parsed.documents
        .map((d: any) => String(d?.name || '').split('/').pop())
        .filter(Boolean)
    : [];
  return { ok: true, status: response.status, message: 'ok', sampleIds: ids };
}

export function formatProbeFailure(label: string, projectId: string, databaseId: string, probe: DatabaseProbe): string {
  const lines = [
    `${label} is not usable: ${projectId} / ${databaseId} -> HTTP ${probe.status}: ${probe.message}`,
  ];
  if (/does not exist/i.test(probe.message)) {
    lines.push(
      `Create the Cloud Firestore database first: Firebase Console -> project ${projectId} -> Build -> Firestore Database -> Create database (${databaseId}).`
    );
  } else if (/permission|denied|403/i.test(probe.message)) {
    lines.push(
      `Firestore security rules denied the request for ${projectId}. Allow read access to /products (temporarily open rules while copying).`
    );
  } else if (/API key|400/i.test(probe.message)) {
    lines.push(`Check the apiKey in the Firebase web config for project ${projectId}.`);
  }
  return lines.join('\n');
}
