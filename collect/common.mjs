// 공통 도구: 한국 시간, 조건 판정, 안전한 요청
export function kstNow() {
  return new Date(Date.now() + 9 * 3600 * 1000);
}
export function kstToday() {
  return kstNow().toISOString().slice(0, 10);
}
export function kstStamp() {
  return kstNow().toISOString().slice(0, 16).replace('T', ' ');
}

// 여러 모양의 날짜를 YYYY-MM-DD 로. 알 수 없으면 null (지어내지 않음)
export function toDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-./]?(\d{2})[-./]?(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (/^\d{10}$/.test(s)) {
    return new Date(Number(s) * 1000 + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  return null;
}

export function clean(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 접속이 잠깐 안 될 때를 대비해 3번까지 다시 시도 (10초, 40초 쉬고)
export async function getText(url, opt = {}) {
  const waits = [10000, 40000];
  let last;
  for (let i = 0; i <= waits.length; i++) {
    try {
      const res = await fetch(url, {
        ...opt,
        headers: { 'User-Agent': 'apply-notebook/1.0 (personal daily reader)', ...(opt.headers || {}) },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) return await res.text();
      last = new Error(`사이트 응답 오류 ${res.status}`);
      if (res.status < 500) throw last; // 인증키 오류 등은 다시 해도 같으므로 바로 끝냄
    } catch (e) {
      if (e === last) throw e;
      const code = e.cause?.code || e.name || '';
      last = new Error(`접속 안 됨 (${code || e.message})`);
    }
    if (i < waits.length) await sleep(waits[i]);
  }
  throw last;
}

// 연봉 문구에서 만원 단위 숫자를 뽑음. 못 뽑으면 null
export function salaryManwon(text) {
  if (!text) return null;
  const s = String(text).replace(/,/g, '');
  // "3800~4000만원" 같은 범위는 낮은 쪽을 기준으로 봄
  let m = /만/.test(s) ? s.match(/(\d{4,5})/) : null;
  if (m) return Number(m[1]);
  m = s.match(/(\d)\s*억/);
  if (m) return Number(m[1]) * 10000;
  return null;
}

// NCS 대분류나 기관의 '대학회계' 예산명은 실제 모집 직무의 근거가 아님.
export function jobRelevance(job) {
  const title = String(job.title || '').replace(/대학회계/g, '');
  const specificField = String(job.jobField || '').replace(/경영[.·ㆍ,/\s]*회계[.·ㆍ,/\s]*사무/g, '');
  const role = [title, job.roleTitle, job.duties, specificField].filter(Boolean).join(' ');
  const core = /회계|세무|결산|자금|재무|경리|기장|출납|정산|전표|증빙|사무|일반행정|행정직|행정실무|행정지원|행정업무|경영지원|예산집행|예산 집행/;
  // 전산행정은 사무행정과 다름. 혼합 공고도 상세 직무를 확인하기 전엔 보내지 않음.
  if (/전산|정보보호|정보화|정보통신|개발자|프로그래|간호|실습원|연구직|기술직|운전|미화|경비|조리|방호|영업직|매장|물류|비서/.test(role)) {
    return { 맞음: false, 이유: '무관 직무 또는 혼합 직무 미확인' };
  }
  if (/장애/.test(title)) return { 맞음: false, 이유: '제한경쟁 지원자격 미확인' };
  if (/(공인회계사|세무사).{0,20}(필수|소지|보유|자격을 갖춘)/.test(job.qualification || '') || /근무\s*세무사|세무사\s*(채용|모집)/.test(title)) {
    return { 맞음: false, 이유: '별도 전문자격 필요' };
  }
  const match = role.match(core);
  if (match) return { 맞음: true, 이유: `직무: ${match[0]} (모집명·세부직무 기준)` };
  return { 맞음: false, 이유: '모집 직무 미확인 (직무 대분류만으로 알리지 않음)' };
}

// 내 조건에 맞는지 판정. 결과: { 맞음, 우선, 이유[] }
export function judge(job, cond) {
  const reasons = [];
  const hay = [job.title, job.jobField].filter(Boolean).join(' ');
  const loc = [job.location, job.org, job.title].filter(Boolean).join(' ');

  if (cond.제외단어.some((w) => (job.title || '').includes(w))) {
    return { 맞음: false, 우선: false, 이유: ['제외 단어'] };
  }
  const relevance = jobRelevance(job);
  if (!relevance.맞음) return { 맞음: false, 우선: false, 이유: [relevance.이유] };
  reasons.push(relevance.이유);
  if (/인사|총무|급여|4대보험|4대 보험/.test(hay)) reasons.push('인사·총무 등 겸임 범위 확인 필요');

  const pri = cond.우선지역.find((w) => loc.includes(w));
  const allowed = cond.허용지역.find((w) => (job.location || '').includes(w));
  if (pri) reasons.push(`우선 지역: ${pri}`);
  else if (allowed) reasons.push(`지역: ${allowed}`);
  else if (job.location) return { 맞음: false, 우선: false, 이유: ['지역 불일치'] };
  else {
    // 근무지 칸이 없는 출처: 기관명·제목에 수도권 단어가 있을 때만 남김
    const near = cond.근무지없을때필수단어.find((w) => loc.includes(w));
    if (!near) return { 맞음: false, 우선: false, 이유: ['지역 확인 불가'] };
    reasons.push(`지역 추정: ${near} (근무지 미확인)`);
  }

  // "비정규직" 안의 "정규직" 글자에 속지 않도록 먼저 지우고 찾음
  const empText = [job.empType, job.title].filter(Boolean).join(' ').replace(/비정규직/g, '');
  const empHit = cond.우선고용형태.find((w) => empText.includes(w));
  if (empHit) reasons.push(`고용형태: ${empHit}`);
  else if (!job.empType) reasons.push('고용형태 미확인');
  else return { 맞음: false, 우선: false, 이유: [`고용형태: ${job.empType}`] }; // 비정규직만 뽑는 공고는 제외

  const sal = salaryManwon(job.salary);
  if (sal !== null && sal < cond.최소연봉만원) {
    return { 맞음: false, 우선: false, 이유: [`연봉 ${sal}만원`] };
  }
  if (sal === null) reasons.push('연봉 미확인');
  else reasons.push(`연봉 ${sal}만원`);

  const 우선 = Boolean(pri) && Boolean(empHit) && sal !== null && sal >= cond.우선연봉만원;
  return { 맞음: true, 우선, 이유: reasons };
}
