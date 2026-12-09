// 출처별 수집. 각 함수는 공고 배열을 돌려줌. 확인 못 한 값은 null (화면에서 "미확인")
import { getText, sleep, toDate, clean } from './common.mjs';

const strip = (h) => clean(String(h).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'));

// 1) 잡알리오 (공공데이터포털 "공공기관 채용정보 조회서비스")
export async function alio(cfg, env) {
  const key = env.DATA_GO_KR_KEY;
  if (!key) return { skipped: '인증키 없음' };
  const out = [];
  let page = 1;
  let total = Infinity;
  while (out.length < total && page <= 30) {
    const u = new URL('https://apis.data.go.kr/1051000/recruitment/list');
    u.searchParams.set('serviceKey', key);
    u.searchParams.set('resultType', 'json');
    u.searchParams.set('ongoingYn', 'Y');
    u.searchParams.set('numOfRows', '100');
    u.searchParams.set('pageNo', String(page));
    const body = JSON.parse(await getText(u));
    if (body.resultCode !== undefined && Number(body.resultCode) !== 200) {
      throw new Error(`잡알리오 응답 코드 ${body.resultCode} ${body.resultMsg || ''}`);
    }
    const rows = body.result || [];
    total = Number(body.totalCount ?? rows.length);
    if (rows.length === 0) break;
    for (const r of rows) {
      const sn = r.recrutPblntSn ?? r.sn;
      if (sn === undefined || !r.recrutPbancTtl) {
        throw new Error('잡알리오 응답 항목 이름이 예상과 다름: ' + Object.keys(r).slice(0, 12).join(','));
      }
      out.push({
        id: `alio:${sn}`,
        source: '잡알리오',
        sector: '공공',
        org: clean(r.instNm),
        title: clean(r.recrutPbancTtl),
        jobField: clean(r.ncsCdNmLst),
        posted: toDate(r.pbancBgngYmd),
        deadline: toDate(r.pbancEndYmd),
        headcount: r.recrutNope === undefined || r.recrutNope === null ? null : String(r.recrutNope),
        empType: clean(r.hireTypeNmLst),
        location: clean(r.workRgnNmLst),
        qualification: clean(r.aplyQlfcCn),
        careerType: clean(r.recrutSeNm),
        salary: null,
        url: clean(r.srcUrl),
      });
    }
    page += 1;
    await sleep(500);
  }
  return { jobs: out };
}

// 2) 사람인 API
export async function saramin(cfg, env) {
  const key = env.SARAMIN_KEY;
  if (!key) return { skipped: '인증키 없음' };
  const out = [];
  for (const mid of cfg.사람인.직무상위코드) {
    const u = new URL('https://oapi.saramin.co.kr/job-search');
    u.searchParams.set('access-key', key);
    u.searchParams.set('loc_cd', cfg.사람인.지역코드);
    u.searchParams.set('job_mid_cd', mid);
    u.searchParams.set('job_type', cfg.사람인.고용형태코드);
    u.searchParams.set('sort', 'pd');
    u.searchParams.set('count', '110');
    const body = JSON.parse(await getText(u, { headers: { Accept: 'application/json' } }));
    if (body.code !== undefined && body.message) throw new Error(`사람인 오류 ${body.code} ${body.message}`);
    const rows = body.jobs?.job || [];
    for (const r of rows) {
      const p = r.position || {};
      out.push({
        id: `saramin:${r.id}`,
        source: '사람인',
        sector: '민간',
        org: clean(r.company?.detail?.name),
        title: clean(p.title),
        jobField: clean(p['job-code']?.name),
        posted: toDate(r['posting-timestamp']),
        deadline: r['close-type']?.code === '1' ? toDate(r['expiration-timestamp']) : null,
        deadlineNote: clean(r['close-type']?.name),
        headcount: null,
        empType: clean(p['job-type']?.name),
        location: clean(p.location?.name),
        qualification: [clean(p['experience-level']?.name), clean(p['required-education-level']?.name)].filter(Boolean).join(' / ') || null,
        careerType: clean(p['experience-level']?.name),
        salary: clean(r.salary?.name),
        url: clean(r.url),
      });
    }
    await sleep(1000);
  }
  return { jobs: out };
}

// 3) 나라일터 공개 목록 (하루 1회, 앞쪽 몇 쪽만)
export async function gojobs(cfg) {
  const base = 'https://www.gojobs.go.kr/apmList.do?menuNo=401&mngrMenuYn=N&selMenuNo=400&upperMenuNo=&searchJobsecode=020';
  const out = [];
  for (let page = 1; page <= cfg.나라일터.읽을쪽수; page++) {
    const html = await getText(`${base}&pageIndex=${page}`);
    const tbody = html.split('<!-- DATA -->')[1] || '';
    const rows = tbody.split(/<tr[\s>]/).slice(1);
    let n = 0;
    for (const row of rows) {
      const m = row.match(/fn_apmView\('(\w+)',\s*'(\d+)'\)"\s*>([\s\S]*?)<\/a>/);
      if (!m) continue;
      const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => strip(x[1]));
      // 칸 순서: 번호, 공고명, 기관명, 공고게시일, 접수마감일, 조회
      out.push({
        id: `gojobs:${m[2]}`,
        source: '나라일터',
        sector: '공공',
        org: tds[2] || null,
        title: strip(m[3]),
        jobField: null,
        posted: toDate(tds[3]),
        deadline: toDate(tds[4]),
        headcount: null,
        empType: null,
        location: null,
        qualification: null,
        careerType: null,
        salary: null,
        url: 'https://www.gojobs.go.kr/apmList.do?menuNo=401&mngrMenuYn=N&selMenuNo=400&upperMenuNo=',
        urlNote: '목록에서 제목으로 찾기',
      });
      n += 1;
    }
    if (n === 0) {
      if (page === 1) throw new Error('나라일터 목록에서 공고를 찾지 못함 (화면 구조 변경 가능)');
      break;
    }
    if (page < cfg.나라일터.읽을쪽수) await sleep(cfg.나라일터.쪽사이대기초 * 1000);
  }
  return { jobs: out };
}

export const SOURCES = [
  { name: '잡알리오', fn: alio },
  { name: '사람인', fn: saramin },
  { name: '나라일터', fn: gojobs },
];
