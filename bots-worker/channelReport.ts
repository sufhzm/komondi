/**
 * Diagnostic: lists the Telegram channel posts (message id, media type, title)
 * by reading the public channel page. Usage: npx tsx bots-worker/channelReport.ts
 */
const CHANNEL_URL = 'https://t.me/s/komondi';

function decodeHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function main(): Promise<void> {
  const response = await fetch(CHANNEL_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const html = await response.text();
  const blocks = html.split('tgme_widget_message_wrap').slice(1);
  const rows: Array<{ id: string; media: string; title: string }> = [];
  for (const block of blocks) {
    const idMatch = block.match(/data-post="([^"]+)"/);
    const photo = /tgme_widget_message_photo/.test(block);
    const video = /tgme_widget_message_video/.test(block);
    const textMatch = block.match(/tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const text = textMatch ? decodeHtml(textMatch[1]) : '';
    const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean) || '';
    rows.push({
      id: idMatch ? idMatch[1] : '?',
      media: video ? 'video' : photo ? 'photo' : 'text',
      title: firstLine.slice(0, 60),
    });
  }
  for (const row of rows) console.log(`${row.id}\t${row.media}\t${row.title}`);
  console.log(`total=${rows.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
