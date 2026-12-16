// 조건 판정이 맞게 도는지 가짜 공고로 확인 (인터넷 사용 안 함)
import { judge, kstToday, toDate, salaryManwon } from './common.mjs';
import { readFileSync } from 'node:fs';

const cond = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).조건;
const cases = [
  ['공공 정규 광명 회계', { title: '일반직(회계) 채용', org: '광명○○공사', location: '경기', empType: '정규직', salary: null }, '맞음'],
  ['민간 구로 연봉 3,500', { title: '회계 담당자', org: 'A사', location: '서울 구로구', empType: '정규직', salary: '3,500만원' }, '제외'],
  ['민간 금천 연봉 4,200', { title: '재무회계 경력', org: 'B사', location: '서울 금천구', empType: '정규직', salary: '4,200만원' }, '맞음(우선)'],
  ['민간 금천 연봉 3,900', { title: '세무 담당', org: 'B사', location: '서울 금천구', empType: '정규직', salary: '3,900만원' }, '맞음'],
  ['부산 회계', { title: '회계직 채용', org: 'C공단', location: '부산', empType: '정규직', salary: null }, '제외'],
  ['합격자 발표', { title: '회계직 최종합격자 공고', org: '서울○○', location: '서울', empType: null, salary: null }, '제외'],
  ['기간제 사무', { title: '기간제근로자(사무보조) 채용', org: '구로구', location: null, empType: null, salary: null }, '제외'],
  ['비정규직만 뽑는 공공 공고', { title: '직원 채용', jobField: '경영.회계.사무', org: 'D원', location: '서울', empType: '비정규직', salary: null }, '제외'],
  ['직무 대분류만 있는 공고', { title: '직원 채용', jobField: '경영.회계.사무', org: 'E원', location: '서울', empType: '정규직,비정규직', salary: null }, '제외'],
  ['전산행정 오탐 방지', { title: '전산행정(응급의료정보화팀)', jobField: '경영.회계.사무', location: '서울', empType: '무기계약직' }, '제외'],
  ['대학회계 실습원 오탐 방지', { title: '서울과학기술대학교 대학회계 연봉제직원(실습원 라급)', location: '서울' }, '제외'],
  ['사무행정직 포함', { title: '사무행정직 6급 채용', location: '서울', empType: '정규직' }, '맞음'],
  ['사무보조 장애 제한 확인', { title: '공무직근로자(사무보조-장애)', org: '서울청' }, '제외'],
  ['정산 담당 포함', { title: '매입매출 정산 담당', location: '서울 금천구', empType: '정규직', salary: '4,000만원' }, '맞음(우선)'],
  ['총무 단독 제외', { title: '총무 담당', location: '서울', empType: '정규직' }, '제외'],
  ['근무지 없는 지방 기관', { title: '공무직(행정) 채용', org: '전북○○청', location: null, empType: null, salary: null }, '제외'],
];
let bad = 0;
for (const [name, job, want] of cases) {
  const v = judge(job, cond);
  const got = v.맞음 ? (v.우선 ? '맞음(우선)' : '맞음') : '제외';
  if (got !== want) bad += 1;
  console.log(`${got === want ? '통과' : '틀림'} | ${name} | 결과 ${got} | ${v.이유.join(', ')}`);
}
const d = [toDate('20261231'), toDate('2026.12.05'), toDate(''), salaryManwon('3,800~4,000만원'), salaryManwon('회사내규에 따름')];
const dOk = JSON.stringify(d) === JSON.stringify(['2026-12-31', '2026-12-05', null, 3800, null]);
if (!dOk) bad += 1;
console.log(`${dOk ? '통과' : '틀림'} | 날짜·연봉 읽기 | ${JSON.stringify(d)}`);
console.log(`오늘(한국 시간): ${kstToday()} / 틀린 항목 ${bad}개`);
process.exit(bad ? 1 : 0);
