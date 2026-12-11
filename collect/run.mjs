// 매일 1회 실행: 출처별 수집 → 조건 판정 → data/jobs.json, data/status.json, data/new.json 저장
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SOURCES } from './sources.mjs';
import { judge, kstToday, kstStamp } from './common.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', 'data');

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const cfg = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
await mkdir(dataDir, { recursive: true });
const jobsFile = path.join(dataDir, 'jobs.json');
const statusFile = path.join(dataDir, 'status.json');
const old = await readJson(jobsFile, { jobs: [] });
const oldStatus = await readJson(statusFile, { sources: {} });
const byId = new Map(old.jobs.map((j) => [j.id, j]));
const today = kstToday();
const status = { updated: kstStamp(), sources: { ...oldStatus.sources } };
const fresh = [];

for (const src of SOURCES) {
  const prev = status.sources[src.name] || {};
  // 오늘 이미 성공한 출처는 다시 읽지 않음 (하루 1회 원칙, 낮 실행은 아침에 실패한 곳만 다시 시도)
  if (prev.상태 === '성공' && (prev.마지막성공 || '').startsWith(today) && !process.argv.includes('--force')) {
    console.log(`[${src.name}] 오늘 이미 수집함: 건너뜀`);
    continue;
  }
  try {
    const res = await src.fn(cfg, process.env);
    if (res.skipped) {
      status.sources[src.name] = { ...prev, 상태: '건너뜀', 사유: res.skipped, 시도: kstStamp() };
      console.log(`[${src.name}] 건너뜀: ${res.skipped}`);
      continue;
    }
    let added = 0;
    let matched = 0;
    for (const j of res.jobs) {
      const v = judge(j, cfg.조건);
      if (!v.맞음) continue;
      matched += 1;
      const before = byId.get(j.id);
      const ct = j.careerType || '';
      const 경력요구 = !ct ? null : ct.includes('경력') && !ct.includes('신입') ? '경력 필수' : ct.includes('경력') ? '신입·경력 모두' : '신입 가능';
      const rec = { ...j, 경력요구, 우선: v.우선, 이유: v.이유, firstSeen: before?.firstSeen || today, lastSeen: today };
      byId.set(j.id, rec);
      if (!before) {
        added += 1;
        fresh.push(rec);
      }
    }
    status.sources[src.name] = { 상태: '성공', 시도: kstStamp(), 마지막성공: kstStamp(), 읽은건수: res.jobs.length, 조건맞음: matched, 새공고: added };
    console.log(`[${src.name}] 성공: 읽음 ${res.jobs.length} / 조건 맞음 ${matched} / 새 공고 ${added}`);
  } catch (e) {
    status.sources[src.name] = { ...prev, 상태: '실패', 사유: String(e.message || e).slice(0, 200), 시도: kstStamp() };
    console.log(`[${src.name}] 실패: ${e.message}`);
  }
}

// 마감 지난 공고는 종료 처리 (한국 시간 기준). 마감일을 모르면 그대로 둠
const jobs = [...byId.values()].map((j) => ({
  ...j,
  state: j.deadline && j.deadline < today ? '종료' : '진행',
}));
jobs.sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1);

const open = jobs.filter((j) => j.state === '진행');
status.합계 = {
  전체: jobs.length,
  진행: open.length,
  종료: jobs.length - open.length,
  마감일미확인: open.filter((j) => !j.deadline).length,
  공공: open.filter((j) => j.sector === '공공').length,
  민간: open.filter((j) => j.sector === '민간').length,
};
status.직접확인 = cfg.직접확인;

await writeFile(jobsFile, JSON.stringify({ updated: status.updated, jobs }, null, 1), 'utf8');
await writeFile(statusFile, JSON.stringify(status, null, 1), 'utf8');
await writeFile(path.join(dataDir, 'new.json'), JSON.stringify({ date: today, jobs: fresh.filter((j) => !j.deadline || j.deadline >= today) }, null, 1), 'utf8');
console.log(`합계: 진행 ${open.length} / 종료 ${jobs.length - open.length} / 이번에 새로 들어온 공고 ${fresh.length}`);
