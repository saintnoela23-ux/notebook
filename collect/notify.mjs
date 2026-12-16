// 텔레그램 알림. 조건에 맞는 새 공고가 있을 때만 보냄
//   node collect/notify.mjs          평소 실행
//   node collect/notify.mjs --test   테스트 알림 1건 보내기
//   node collect/notify.mjs --dry    보내지 않고 내용만 출력
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { judge, kstNow, kstToday } from './common.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', 'data');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const TEST = args.includes('--test');
const REVIEW = args.includes('--review'); // 기존 진행 공고를 새 필터로 1회 재검토
const token = process.env.TELEGRAM_BOT_TOKEN;
const chat = process.env.TELEGRAM_CHAT_ID;

const esc = (s) => String(s ?? '미확인').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const val = (v) => (v === null || v === undefined || v === '' ? '미확인' : v);

function dday(deadline) {
  if (!deadline) return '마감일 미확인';
  const diff = Math.round((Date.parse(deadline) - Date.parse(kstToday())) / 86400000);
  const md = deadline.slice(5).replace('-', '/');
  return diff === 0 ? `오늘 마감 (${md})` : `D-${diff} (${md})`;
}

function card(j) {
  const lines = [
    `<b>${esc(j.org)}</b> · ${j.sector === '공공' ? '공공기관' : '민간'}${j.우선 ? ' · 우선' : ''}`,
    esc(j.title),
    `마감: ${dday(j.deadline)} / 인원: ${esc(val(j.headcount))}${j.headcount ? '명' : ''}`,
    `고용형태: ${esc(val(j.empType))} / 근무지: ${esc(val(j.location))}`,
  ];
  if (j.sector === '공공') lines.push(`경력 조건: ${esc(val(j.경력요구))}`);
  lines.push(`연봉: ${esc(val(j.salary))}`);
  const relevance = j.이유?.find((s) => s.startsWith('직무:'));
  if (relevance) lines.push(esc(relevance));
  if (j.이유?.some((s) => s.includes('겸임'))) lines.push('겸임 범위 확인 필요');
  if (REVIEW) lines.push('접수 상태·퇴근시간·야근·실근무지는 원문 확인 필요');
  if (j.url) lines.push(`<a href="${esc(j.url)}">원문 보기</a>${j.urlNote ? ` (${esc(j.urlNote)})` : ''}`);
  return lines.join('\n');
}

// 텔레그램 한 번에 4,096자까지라 나눠 보냄
function chunks(header, cards) {
  const out = [];
  let cur = header;
  for (const c of cards) {
    if ((cur + '\n\n' + c).length > 3800) {
      out.push(cur);
      cur = c;
    } else cur += '\n\n' + c;
  }
  out.push(cur);
  return out;
}

async function send(text) {
  if (DRY) {
    console.log('----- 보낼 내용 -----\n' + text.replace(/<[^>]+>/g, '') + '\n');
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => ({}));
  if (!body.ok) throw new Error(`텔레그램 전송 실패: ${body.description || res.status}`);
}

if (!DRY && (!token || !chat)) {
  console.log('알림 건너뜀: 텔레그램 설정 없음');
  process.exit(0);
}

if (TEST) {
  await send('지원 노트 테스트 알림\n이 글이 보이면 알림 설정이 끝난 것임.');
  console.log('테스트 알림 보냄');
  process.exit(0);
}

const fresh = JSON.parse(await readFile(path.join(dataDir, 'new.json'), 'utf8').catch(() => '{"jobs":[]}'));
const status = JSON.parse(await readFile(path.join(dataDir, 'status.json'), 'utf8').catch(() => '{"sources":{}}'));
const cond = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8')).조건;
const candidates = REVIEW ? JSON.parse(await readFile(path.join(dataDir, 'jobs.json'), 'utf8')).jobs : fresh.jobs;
const filtered = candidates.filter((j) => !j.deadline || j.deadline >= kstToday()).flatMap((j) => {
  const verdict = judge(j, cond);
  return verdict.맞음 ? [{ ...j, 우선: verdict.우선, 이유: verdict.이유 }] : [];
});
console.log(`직무·조건 재검토: 후보 ${candidates.length} / 알림 ${filtered.length} / 제외 ${candidates.length - filtered.length}`);
let sent = 0;

// 1) 조건에 맞는 새 공고
if (filtered.length > 0) {
  const sorted = [...filtered].sort((a, b) => Number(b.우선) - Number(a.우선) || ((a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1));
  for (const part of chunks(`<b>${REVIEW ? '직무 필터 시험 · 기존 공고 재검토' : '새 공고'} ${sorted.length}건</b> (${REVIEW ? kstToday() : fresh.date})`, sorted.map(card))) {
    await send(part);
    sent += 1;
  }
}

// 아침 실행(11시 전)과 낮 재시도 실행을 구분
const morning = kstNow().getUTCHours() < 11;

// 2) 낮 재시도까지 실패한 출처만 알려 줌 (아침에 잠깐 안 된 것은 낮에 다시 시도하므로 알리지 않음)
const failed = Object.entries(status.sources || {}).filter(([, v]) => v.상태 === '실패');
if (!REVIEW && failed.length > 0 && (!morning || args.includes('--dry'))) {
  await send('<b>오늘 수집이 안 된 출처</b>\n' + failed.map(([n, v]) => `· ${esc(n)}: ${esc(v.사유)}`).join('\n') + '\n\n기존 목록은 그대로 있음. 내일 아침 자동으로 다시 시도. 따로 하실 일 없음.');
  sent += 1;
}

// 3) 월요일 아침마다: 자동 수집이 안 되는 곳 직접 확인 안내
if (!REVIEW && morning && kstNow().getUTCDay() === 1 && (status.직접확인 || []).length > 0) {
  await send('<b>이번 주 직접 확인할 곳</b>\n' + status.직접확인.map((d) => `· <a href="${esc(d.주소)}">${esc(d.이름)}</a>`).join('\n'));
  sent += 1;
}

console.log(sent === 0 ? '새 공고 없음: 알림 보내지 않음' : `알림 ${sent}건 ${DRY ? '출력' : '보냄'}`);
