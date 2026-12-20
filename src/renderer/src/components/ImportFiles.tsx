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
  return (
    <Modal title="ملفات الاستيراد" onClose={onClose} width={760}>
      <p className="muted">
        كل ملف Excel استوردتو لحالو. إذا ملف انستورد بالغلط احذفو من هون: كمياتو بتنلغى وموادو الجديدة بتنحذف، والملفات التانية ما بتتأثر. المادة اللي صار عليها
        فاتورة أو شغل بتضل.
      </p>
      {!list.length ? (
        <Empty>ما في ملفات مستوردة لهلق. (الاستيراد القديم بتلاقي كمياتو بالجرد وعمليات المخزون ← السجل، وفيك تحذفو من هناك)</Empty>
      ) : (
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
    </Modal>
  );
}
