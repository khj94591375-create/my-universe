import { useEffect, useState } from 'react';
import { EvidenceWithContext } from '../../shared/EvidenceWithContext';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { ConfirmBar } from '../../../components/ConfirmBar';
import {AiBadge, KindTag} from '../../../components/Badges';
import { EmptyState } from '../../../components/EmptyState';
import { Tag } from '../../../components/Tag';
import { copy } from '../../../config/copy';
import { art } from '../../../config/art';
import { deleteAppearance, fetchChunkSeqs } from '../../../data/episodes';
import { acceptResolution, confirmItems, deleteItem, updateItem } from '../../../data/items';
import { StatusTag } from '../../../components/Badges';
import { recomputeCoOccur } from '../../../features/analysis/runRules';
import { save } from '../../../features/works/save';
import { isUnconfirmedAi } from '../../../features/ai/review';
import { useCanWrite, useWork } from '../../../features/works/useWork';
import { useWorkData } from '../../../features/works/workData';
import { useAnalyzeRun } from '../../../features/ai/analyzeTracker';
import s from './review.module.css';

/** 회차별 정리 결과: 이름, 종류, 출처, 근거 문장, 회차·장면 + 맞아요/고치기/지우기. */
export function ReviewListSection({ workId, nos }: { workId: string; nos: number[] }) {
  const { data } = useWorkData(workId);
  const { work } = useWork(workId);
  const canWrite = useCanWrite(work);
  const [seqs, setSeqs] = useState<Map<string, number>>(new Map());
  const [removing, setRemoving] = useState<string | null>(null);
  // 회차가 많으면(3개 이상) 첫 회차만 펼친다. 누른 회차는 기억
  const [openEps, setOpenEps] = useState<Set<string> | null>(null);
  const run = useAnalyzeRun(workId);

  const episodes = data ? data.episodes.filter((e) => nos.length === 0 || nos.includes(e.no)) : [];
  const epKey = episodes.map((e) => `${e.id}:${e.analyzed_at}`).join(',');
  useEffect(() => {
    let alive = true;
    fetchChunkSeqs(episodes.map((e) => e.id)).then(
      (m) => alive && setSeqs(m),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [epKey]);

  if (!data) return null;
  if (episodes.length === 0) return <EmptyState art={art.emptyAnalysis} title={copy.review.noEps} />;

  return (
    <>
      {data.items.length === 0 && (
        <Card tone="highlight">
          <p>{copy.review.emptyBible}</p>
          <Link to={`/w/${workId}/bible`} className={s.link}>
            {copy.review.toBible}
          </Link>
        </Card>
      )}
      {episodes.map((ep) => {
        // 회수 추정(제안)은 따로 보여 준다
        const resolves = data.appearances.filter((a) => a.episode_id === ep.id && a.source === 'ai' && a.role === 'resolve');
        const apps = data.appearances
          .filter((a) => a.episode_id === ep.id && !(a.source === 'ai' && a.role === 'resolve'))
          .sort((x, y) => (seqs.get(x.chunk_id ?? '') ?? 99) - (seqs.get(y.chunk_id ?? '') ?? 99));
        // 같은 장면에 함께 나온 쌍(이 회차 안에서)
        const byChunk = new Map<string, Set<string>>();
        for (const a of apps) if (a.chunk_id) byChunk.set(a.chunk_id, (byChunk.get(a.chunk_id) ?? new Set()).add(a.item_id));
        const pairs = new Map<string, number>();
        for (const set of byChunk.values()) {
          const ids = [...set].sort();
          for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.set(`${ids[i]}|${ids[j]}`, (pairs.get(`${ids[i]}|${ids[j]}`) ?? 0) + 1);
        }
        const foundIds = [...new Set(apps.map((a) => a.item_id))];
        const aiIds = foundIds.filter((id) => {
          const it = data.itemById.get(id);
          return it != null && isUnconfirmedAi(it);
        });
        const many = episodes.length > 2;
        const isOpen = !many || (openEps ?? new Set([episodes[0].id])).has(ep.id);
        const toggle = () =>
          setOpenEps((old) => {
            const next = new Set(old ?? [episodes[0].id]);
            if (next.has(ep.id)) next.delete(ep.id);
            else next.add(ep.id);
            return next;
          });
        // 회차 머리줄: 개수 요약 + 이 회차 AI 추정 한 번에 확정 + 접기·펼치기(여러 회차를 한꺼번에 올렸을 때 하나씩 누르지 않게)
        const head = (
          <div className={s.epHead}>
            <span className={s.muted}>{copy.review.epSummary(foundIds.length, aiIds.length)}</span>
            {canWrite && aiIds.length > 0 && (
              <Button size="sm" onClick={() => save(workId, () => confirmItems(aiIds), copy.review.confirmedEp(ep.no, aiIds.length))}>
                {copy.review.confirmEp(aiIds.length)}
              </Button>
            )}
            {many && (
              <Button size="sm" variant="ghost" aria-expanded={isOpen} onClick={toggle}>
                {isOpen ? copy.review.collapse : copy.review.expand}
              </Button>
            )}
          </div>
        );
        if (!isOpen) {
          return (
            <Card key={ep.id} tone="plain" title={copy.review.epHead(ep.no, ep.title ?? `${ep.no}화`)}>
              {head}
            </Card>
          );
        }
        return (
          <Card key={ep.id} tone="plain" title={copy.review.epHead(ep.no, ep.title ?? `${ep.no}화`)}>
            {head}
            {/* 맞춤법 검사는 선택(설명은 화면 위 한 줄에만) */}
            <p className={s.muted}>
              <Link to={`/w/${workId}/episodes?open=${ep.no}&check=1`} className={s.link}>
                {copy.spell.afterUpload}
              </Link>
            </p>
            {apps.length === 0 ? (
              <p className={s.muted}>{run?.running && run.nos.includes(ep.no) ? copy.ai.stillRunning : copy.review.noneFound}</p>
            ) : (
              <ul className={s.rows}>
                {/* 같은 회차 안에서는 항목마다 한 줄로 묶는다(장면 번호는 함께 표시) */}
                {[...new Set(apps.map((a) => a.item_id))].map((itemId) => {
                  const item = data.itemById.get(itemId);
                  if (!item) return null;
                  const mine = apps.filter((a) => a.item_id === itemId);
                  const first = mine[0];
                  const scenes = [...new Set(mine.map((a) => (a.chunk_id ? seqs.get(a.chunk_id) : null)).filter((n): n is number => n != null))];
                  const isAi = isUnconfirmedAi(item);
                  const foundByAi = mine.some((a) => a.source === 'ai') || item.source === 'ai';
                  const key = `${ep.id}|${itemId}`;
                  return (
                    <li key={key} className={s.row}>
                      <div className={s.rowHead}>
                        <strong>{item.name}</strong>
                        <KindTag kind={item.kind} />
                        {/* 표시는 예외만: AI 추정(확인 전), AI가 찾고 작가가 확정한 것. 규칙으로 찾은 확정 항목은 표시 없이 */}
                        {isAi ? <AiBadge evidence={first.evidence} /> : foundByAi ? <Tag tone="ok" plain>{copy.labels.aiConfirmed}</Tag> : null}
                        <span className={s.muted}>{copy.review.scenes(scenes)}</span>
                        {canWrite && (
                          <span className={s.actions}>
                            {isAi && (
                              <Button size="sm" onClick={() => save(workId, () => updateItem(item.id, { confirmed: true }), copy.review.okDone(item.name))}>
                                {copy.review.ok}
                              </Button>
                            )}
                            <Link to={`/w/${workId}/bible`} className={s.link}>
                              {copy.review.fix}
                            </Link>
                            <Button variant="ghost" size="sm" onClick={() => setRemoving(key)}>
                              {isAi ? copy.review.removeAi : copy.review.removeEp}
                            </Button>
                          </span>
                        )}
                      </div>
                      <EvidenceWithContext workId={workId} text={first.evidence} ep={ep.no} hideEp />
                      {removing === key && (
                        <ConfirmBar
                          // 확인 전 AI 추정은 "틀렸어요" = 설정집에서도 지움(숫자·설정집에 남지 않게). 규칙·확정 항목은 이 회차 기록만
                          message={isAi ? copy.review.removeAiConfirm(item.name) : copy.review.removeConfirm(item.name, ep.no)}
                          confirmLabel={copy.review.remove}
                          cancelLabel={copy.review.cancel}
                          onCancel={() => setRemoving(null)}
                          onConfirm={async () => {
                            await save(
                              workId,
                              async () => {
                                if (isAi) await deleteItem(item.id);
                                else for (const a of mine) await deleteAppearance(a.id);
                                await recomputeCoOccur(workId);
                              },
                              isAi ? copy.review.removedAi(item.name) : copy.review.removed,
                            );
                            setRemoving(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {resolves.length > 0 && (
              <div className={s.pairs}>
                <h3>{copy.review.resolveTitle}</h3>
                <ul className={s.rows}>
                  {resolves.map((r) => {
                    const item = data.itemById.get(r.item_id);
                    if (!item) return null;
                    return (
                      <li key={r.id} className={s.row}>
                        <div className={s.rowHead}>
                          <strong>{copy.review.resolveRow(item.name, ep.no)}</strong>
                          <AiBadge evidence={r.evidence} />
                          <StatusTag status={item.status} />
                          {canWrite && (
                            <span className={s.actions}>
                              <Button size="sm" onClick={() => save(workId, () => acceptResolution(item.id, r.id))}>
                                {copy.review.markResolved}
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => save(workId, () => deleteAppearance(r.id), copy.toast.deleted)}>
                                {copy.review.notResolved}
                              </Button>
                            </span>
                          )}
                        </div>
                        <EvidenceWithContext workId={workId} text={r.evidence} ep={ep.no} hideEp />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {/* 장면별 공동 등장: 펼쳐 볼 때만(검토의 중심은 위의 항목 확인) */}
            <details className={s.pairs}>
              <summary>
                {copy.review.pairsTitle} ({pairs.size})
              </summary>
              {pairs.size === 0 ? (
                <p className={s.muted}>{copy.review.pairsNone}</p>
              ) : (
                <div className={s.tags}>
                  {[...pairs].map(([k, n]) => {
                    const [x, y] = k.split('|');
                    return <Tag key={k}>{copy.review.pair(data.itemById.get(x)?.name ?? '', data.itemById.get(y)?.name ?? '', n)}</Tag>;
                  })}
                </div>
              )}
            </details>
          </Card>
        );
      })}
    </>
  );
}
