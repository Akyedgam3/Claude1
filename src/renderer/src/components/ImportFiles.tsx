import { dateText, today, useCompany } from '../api';
import { ConfirmButton, Empty, Modal } from './ui';

/**
 * «ملفات الاستيراد»: كل ملف Excel انستورد للمواد لحالو، وزر «حذف هالملف» بيلغي كمياتو وبيحذف موادو الجديدة
 * (المادة اللي صار عليها شغل تاني بتضل). الملفات التانية ما بتتأثر.
 */
export function ImportFiles({ onClose }: { onClose: () => void }) {
  const { state, call, notify, can } = useCompany();
  const list = Object.values(state.imports ?? {}).sort((a, b) => b.at.localeCompare(a.at));
  const allowed = can('items.manage') && can('stock.adjust');
  // الاستيراد القديم (قبل ما ينحفظ اسم الملف): عمليات «بضاعة أول المدة» اللي ما إلها ملف وما انلغت
  const linked = new Set(list.map((f) => f.adjustmentId).filter(Boolean));
  const voided = new Set(state.adjustments.filter((a) => a.voidOf).map((a) => a.voidOf));
  // دفعات مواد انضافت سوا (استيراد Excel قديم، حتى اللي ما كان فيه كميات)
  const fileItems = new Set(list.flatMap((f) => f.itemIds));
  const live = (id: string) => !!state.items[id] && !state.items[id]!.archived;
  const batches = (state.itemBatches ?? [])
    .filter((b) => !fileItems.has(b.itemIds[0]!) && (b.itemIds.length > 1 || b.adjustmentId))
    .map((b) => {
      const adj = b.adjustmentId ? state.adjustments.find((a) => a.id === b.adjustmentId && !voided.has(a.id)) : undefined;
      return { b, adj, items: b.itemIds.filter(live) };
    })
    .filter((x) => x.items.length || x.adj)
    .reverse();
  const inBatch = new Set(batches.map((x) => x.adj?.id).filter(Boolean));
  const old = state.adjustments
    .filter((a) => a.kind === 'opening' && !a.voidOf && !linked.has(a.id) && !voided.has(a.id) && !inBatch.has(a.id))
    .sort((a, b) => b.number - a.number);
  const done = (r?: { removed: number; kept: number }) => {
    if (r) notify(`انلغت الكميات وانحذف ${r.removed} مادة${r.kept ? `، وضل ${r.kept} لأن عليها شغل` : ''}`);
  };
  const undoOld = async (id: string) => done((await call<{ removed: number; kept: number }>('undoOpening', id, today()))?.value);
  const undoBatch = async (first: string) => done((await call<{ removed: number; kept: number }>('undoItemBatch', first, today()))?.value);
  const names = (ids: string[]) => {
    const n = ids.slice(0, 2).map((id) => state.items[id]?.name).filter(Boolean).join('، ');
    return ids.length > 2 ? `${n}…` : n;
  };
  return (
    <Modal title="ملفات الاستيراد" onClose={onClose} width={760}>
      <p className="muted">
        كل ملف Excel استوردتو لحالو. إذا ملف انستورد بالغلط احذفو من هون: كمياتو بتنلغى وموادو الجديدة بتنحذف، والملفات التانية ما بتتأثر. المادة اللي صار عليها
        فاتورة أو شغل بتضل.
      </p>
      {!list.length && !old.length && !batches.length ? (
        <Empty>ما في ملفات مستوردة لهلق.</Empty>
      ) : !list.length ? null : (
        <table className="data">
          <thead>
            <tr>
              <th>الملف</th>
              <th>التاريخ</th>
              <th className="num">مواد جديدة</th>
              <th>الكميات</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((f) => (
              <tr key={f.id}>
                <td>
                  {f.name}
                  {f.updated ? <small className="muted"> · تحدّث {f.updated}</small> : null}
                </td>
                <td>{dateText(f.date)}</td>
                <td className="num">{f.itemIds.length}</td>
                <td>{f.adjustmentId ? 'بضاعة أول المدة' : '—'}</td>
                <td>
                  {f.undone ? (
                    <span className="tag bad">انحذف{f.undone.kept ? ` (ضل ${f.undone.kept})` : ''}</span>
                  ) : (
                    allowed && (
                      <ConfirmButton
                        className="danger"
                        label="حذف هالملف"
                        confirmLabel="متأكد؟ احذفو"
                        onConfirm={async () => {
                          const r = (await call<{ removed: number; kept: number }>('undoImport', f.id, today()))?.value;
                          if (r) notify(`انحذف «${f.name}»: ${r.removed} مادة${r.kept ? `، وضل ${r.kept} لأن عليها شغل` : ''}`);
                        }}
                      />
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {batches.length > 0 && (
        <>
          <h3>استيراد قديم</h3>
          <p className="muted">
            الاستيراد اللي انعمل قبل ما ينحفظ اسم الملف: كل دفعة مواد انضافت سوا بتطلع هون، مع كمياتها إذا كان فيها. الحذف بيلغي الكميات وبيحذف المواد اللي ما
            إلها شغل غيرها.
          </p>
          <table className="data" data-old-batches>
            <thead>
              <tr>
                <th>المواد</th>
                <th className="num">عددها</th>
                <th>الكميات</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {batches.map(({ b, adj, items }) => (
                <tr key={b.itemIds[0]}>
                  <td>{names(items.length ? items : b.itemIds)}</td>
                  <td className="num">{items.length}</td>
                  <td>{adj ? `بضاعة أول المدة رقم ${adj.number} · ${dateText(adj.date)}` : 'بدون كميات'}</td>
                  <td>
                    {allowed && (
                      <ConfirmButton className="danger" label="حذف هالاستيراد" confirmLabel="متأكد؟ احذفو" onConfirm={() => undoBatch(b.itemIds[0]!)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {old.length > 0 && (
        <>
          <h3>استيراد قديم (بضاعة أول المدة)</h3>
          <p className="muted">الاستيراد اللي انعمل قبل هالنسخة ما إلو اسم ملف، بيطلع هون كعملية «بضاعة أول المدة». الحذف بيلغي كمياتها وبيحذف موادها اللي ما إلها شغل غيرها.</p>
          <table className="data">
            <thead>
              <tr>
                <th>العملية</th>
                <th>التاريخ</th>
                <th className="num">مواد</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {old.map((a) => (
                <tr key={a.id}>
                  <td>
                    رقم {a.number}
                    {a.memo ? <small className="muted"> · {a.memo}</small> : null}
                  </td>
                  <td>{dateText(a.date)}</td>
                  <td className="num">{new Set(a.lines.map((l) => l.itemId)).size}</td>
                  <td>
                    {allowed && <ConfirmButton className="danger" label="حذف هالاستيراد" confirmLabel="متأكد؟ احذفو" onConfirm={() => undoOld(a.id)} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  );
}
