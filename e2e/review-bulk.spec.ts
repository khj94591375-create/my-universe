import { expect, test } from '@playwright/test';
import { MINE, prepare } from './fixtures/app';

/* 테스터 피드백(2026-12-07): ① AI 추정을 지웠는데 위 숫자·설정집에 남음 ② 여러 회차를 한 번에 넣으면 검토가 너무 많아 하나하나 누르기 힘듦 */
const ep = (n: number) => `e8000000-0000-4000-8000-00000000000${n}`;
const it = (n: number) => `f8000000-0000-4000-8000-00000000000${n}`;

async function setup(page: import('@playwright/test').Page) {
  const ctx = await prepare(page, { user: true, mine: true });
  const { db } = ctx;
  for (let n = 1; n <= 3; n++) {
    db.T.episodes.push({ id: ep(n), work_id: MINE, no: n, title: `${n}화`, summary: null, body: `하람${n}이 문을 열었다.`, source_file: 'x', analyzed_at: '2026-12-07T00:00:00Z', created_at: '' });
    for (const k of [0, 1]) {
      const id = it(n * 2 + k);
      db.T.items.push({ id, work_id: MINE, kind: 'character', name: `하람${n}-${k}`, note: null, look: null, status: 'open', source: 'ai', confirmed: false, reference_image_path: null, created_at: '' });
      db.T.appearances.push({ id: `a8000000-0000-4000-8000-0000000000${n}${k}`, item_id: id, episode_id: ep(n), chunk_id: null, evidence: `하람${n}이 문을 열었다.`, source: 'ai', role: 'appear', created_at: '' });
    }
  }
  return ctx;
}

test('AI 추정을 "틀렸어요 · 지우기"하면 설정집과 숫자에서도 사라진다', async ({ page }) => {
  const { db } = await setup(page);
  await page.goto('#/w/' + MINE + '/review');
  await expect(page.getByRole('button', { name: /AI 추정 모두 확정 \(6\)/ })).toBeVisible();
  const row = page.locator('li', { has: page.getByText('하람1-0', { exact: true }) }).first();
  await row.getByRole('button', { name: '틀렸어요 · 지우기' }).click();
  await expect(page.getByText(/설정집에서도 지울까요/)).toBeVisible();
  await page.getByRole('button', { name: '지우기', exact: true }).click();
  await expect(page.getByText('「하람1-0」을(를) 설정집에서 지웠어요.')).toBeVisible();
  await expect(page.getByRole('button', { name: /AI 추정 모두 확정 \(5\)/ })).toBeVisible();
  expect(db.T.items.some((i) => i.id === it(2))).toBe(false);
  await page.goto('#/w/' + MINE + '/bible');
  await expect(page.getByText('하람1-0', { exact: true })).toHaveCount(0);
});

test('여러 회차: 첫 회차만 펼치고, 회차별로 AI 추정을 한 번에 확정', async ({ page }) => {
  const { db } = await setup(page);
  await page.goto('#/w/' + MINE + '/review');
  // 첫 회차만 펼침(나머지는 개수만)
  await expect(page.getByText('하람1-0', { exact: true })).toBeVisible();
  await expect(page.getByText('하람2-0', { exact: true })).toHaveCount(0);
  await expect(page.getByText('나온 항목 2개 · 확인할 AI 추정 2개').nth(1)).toBeVisible();
  // 2화를 펼치지 않고도 한 번에 확정
  await page.getByRole('button', { name: '이 회차 AI 추정 모두 맞아요 (2)' }).nth(1).click();
  await expect(page.getByText('2화의 AI 추정 2개를 확정했어요.')).toBeVisible();
  expect(db.T.items.filter((i) => i.name.startsWith('하람2') && i.confirmed)).toHaveLength(2);
  expect(db.T.items.filter((i) => i.name.startsWith('하람1') && i.confirmed)).toHaveLength(0);
  await expect(page.getByRole('button', { name: /AI 추정 모두 확정 \(4\)/ })).toBeVisible();
  // 펼치기
  await page.getByRole('button', { name: '펼치기' }).first().click();
  await expect(page.getByText('하람2-0', { exact: true })).toBeVisible();
});
