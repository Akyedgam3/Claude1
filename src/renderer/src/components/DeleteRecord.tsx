import { useCompany } from '../api';
import { askConfirm } from './ui';

/** زر حذف نهائي لسجل ما إلو حركات (موظف، شريك، مستخدم، سيارة...). اللي إلو حركات البرنامج بيرفضه وبيقول شو البديل. */
export function DeleteRecord({ method, id, name, onDone }: { method: string; id: string; name: string; onDone: () => void }) {
  const { call, notify } = useCompany();
  return (
    <button
      type="button"
      className="danger"
      onClick={async () => {
        if (!(await askConfirm(`حذف «${name}» نهائياً؟`))) return;
        if (await call(method, id)) {
          notify('انحذف');
          onDone();
        }
      }}
    >
      حذف
    </button>
  );
}
