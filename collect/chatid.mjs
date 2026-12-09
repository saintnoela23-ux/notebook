// 텔레그램 봇에게 아무 글이나 보낸 뒤 실행하면, 받는 사람 번호(chat id)를 찾아 .env 에 적어 줌
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.log('TELEGRAM_BOT_TOKEN 이 비어 있음');
  process.exit(1);
}
const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, { signal: AbortSignal.timeout(30000) });
const body = await res.json().catch(() => ({}));
if (!body.ok) {
  console.log(`봇 확인 실패: ${body.description || res.status} (토큰을 다시 확인)`);
  process.exit(1);
}
const msgs = (body.result || []).map((u) => u.message).filter((m) => m && m.chat && m.chat.type === 'private');
if (msgs.length === 0) {
  console.log('받은 글이 없음: 텔레그램에서 봇 대화방을 열고 아무 글이나 보낸 뒤 다시 실행');
  process.exit(1);
}
const id = String(msgs[msgs.length - 1].chat.id);
const lines = (await readFile(envFile, 'utf8')).split(/\r?\n/).filter((l) => l !== '');
const out = lines.filter((l) => !l.startsWith('TELEGRAM_CHAT_ID='));
out.push(`TELEGRAM_CHAT_ID=${id}`);
await writeFile(envFile, out.join('\n') + '\n', 'utf8');
console.log('받는 사람 번호를 .env 에 적었음');
