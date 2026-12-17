// الجوال: كل جدول قائمة بيتحول لبطاقات (CSS بـ mobile.css). هون منكتب اسم العمود جنب كل قيمة (data-label).
// جداول الفواتير المطبوعة وجداول الإدخال (سطور الفاتورة) بتضل جداول.
const SKIP = '.paper-preview, .print-only, .invoice-doc, .thermal-doc, .doc, .modal .paper';

function label(table: HTMLTableElement): void {
  if (table.classList.contains('lines') || table.closest(SKIP)) return;
  const heads = [...table.querySelectorAll(':scope > thead th')].map((th) => th.textContent?.trim() ?? '');
  if (!heads.length) return;
  table.classList.add('m-cards');
  for (const row of table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr, :scope > tfoot > tr')) {
    let i = 0;
    for (const cell of row.cells) {
      const l = heads[i] ?? '';
      if (cell.dataset['label'] !== l) cell.dataset['label'] = l;
      i += cell.colSpan || 1;
    }
  }
}

export function startTableCards(): void {
  let queued = false;
  const run = () => {
    queued = false;
    document.querySelectorAll<HTMLTableElement>('.content table.table, .debt-detail table.table, .collect table.table').forEach(label);
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  }).observe(document.body, { childList: true, subtree: true });
  run();
}

/**
 * كيبوردات الجوال (Gboard، سامسونج...) بتضل الكلمة الأخيرة «قيد الكتابة» (تحتها خط) وما بتوصل للبرنامج
 * لحتى الكيبورد يثبّتها. فإذا كبس «حفظ» فوراً، كانت تنحفظ بدون آخر كلمة (أو المسح ما بينحسب).
 * الحل: أول ما تنلمس أي زر، منسكّر الكتابة بالخانة (blur) فالكيبورد بيثبّت الكلمة قبل ما يشتغل الزر.
 */
export function startImeCommit(): void {
  const isField = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
    (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(el.type)) || el instanceof HTMLTextAreaElement;
  /**
   * كيبوردات الجوال (سامسونج مع الاقتراحات، شاومي...) بتحتفظ بالكلمة «قيد الكتابة» وما بتبعت «input» لحتى
   * تخلص الكلمة، فـReact بيضل شايف القيمة القديمة («زنوبي» بدل «زنوبي، ٢م»، أو اسم الشركة فاضي).
   * 1) منبعت «input» بإيدنا: React بيقارن مع آخر قيمة شافها وبيحدّث إذا تغيّرت.
   * 2) إذا انكبس زر والخانة فيها شي ما وصل (أو الكلمة لسا قيد الكتابة): منوقّف الكبسة، منسكّر الكيبورد
   *    (فالكلمة بتنبعت)، منحدّث الحالة، وبعد ما تنرسم الشاشة منعيد الكبسة نفسها — هيك «التالي» و«حفظ»
   *    بيشوفوا القيمة الجديدة مش القديمة.
   */
  const sync = (el: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (el && el.isConnected) el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  // React بيحفظ آخر قيمة شافها على الخانة؛ إذا الخانة فيها غيرها يعني في كتابة ما وصلت
  const pending = (el: HTMLInputElement | HTMLTextAreaElement | null): boolean => {
    if (!el || !el.isConnected) return false;
    const t = (el as unknown as { _valueTracker?: { getValue(): string } })._valueTracker;
    return !!t && t.getValue() !== el.value;
  };
  let last: HTMLInputElement | HTMLTextAreaElement | null = null;
  let composing = false;
  let replaying = false;
  // «وسخ»: الكيبورد عمل شي (كتابة/كلمة قيد الكتابة) وReact لسا ما وصله input بعده.
  // تغييرات البرنامج نفسه للخانة (تنسيق، تفريغ بعد اختيار) ما بتحسب، فما منأخّر كبسات عادية.
  const dirty = new WeakSet<EventTarget>();
  const markDirty = (e: Event) => isField(e.target) && dirty.add(e.target);
  document.addEventListener('beforeinput', markDirty, true);
  document.addEventListener('keydown', (e) => (e as KeyboardEvent).keyCode === 229 && markDirty(e), true);
  document.addEventListener('input', (e) => isField(e.target) && dirty.delete(e.target), true);
  document.addEventListener('focusin', (e) => {
    if (isField(e.target)) last = e.target;
  });
  // بعض الكيبوردات (سامسونج بالـWebView) ما بتبعت ولا إشارة وهي عم تركّب الكلمة — لا input ولا composition —
  // والحروف بتبيّن بالخانة بس. فطول ما في خانة مفتوحة منقرا قيمتها كل عُشر ثانية، وإذا React ما شافها منبعتلو input.
  let poll = 0;
  const stopPoll = () => {
    if (poll) window.clearInterval(poll);
    poll = 0;
  };
  document.addEventListener(
    'focusin',
    (e) => {
      stopPoll();
      if (!isField(e.target)) return;
      const el = e.target;
      poll = window.setInterval(() => {
        if (!el.isConnected || document.activeElement !== el) return stopPoll();
        if (pending(el)) sync(el);
      }, 100);
    },
    true,
  );
  document.addEventListener('focusout', stopPoll, true);
  // المؤشر بيتحرك مع كل حرف حتى لو الكيبورد ما بعت شي: منلحق الكتابة فوراً بدل ما نستنى الدورة الجاية
  document.addEventListener('selectionchange', () => {
    const el = document.activeElement;
    if (isField(el) && pending(el)) sync(el);
  });
  document.addEventListener('compositionstart', (e) => isField(e.target) && ((composing = true), dirty.add(e.target)), true);
  // كيبورد الجوال (سامسونج، «العربية/تونسي»...) بيضل يركّب الكلمة وما بيبعت «input» لحد ما تخلص:
  // React كان يضل شايف القيمة القديمة، فالبحث ما يتفلتر، وأي تحديث للشاشة بيمسح الاسم (كله أو قسم منه).
  // بكل حرف منبعت «input» بإيدنا بعد ما تتحدّث الخانة، فالحالة بتلحق الكتابة أول بأول.
  document.addEventListener(
    'compositionupdate',
    (e) => {
      if (!isField(e.target)) return;
      composing = true;
      dirty.add(e.target);
      const el = e.target;
      setTimeout(() => sync(el), 0);
    },
    true,
  );
  document.addEventListener(
    'compositionend',
    (e) => {
      composing = false;
      if (isField(e.target)) setTimeout(() => sync(e.target as HTMLInputElement), 0);
    },
    true,
  );
  document.addEventListener('focusout', (e) => isField(e.target) && sync(e.target), true);
  // بعض الكيبوردات ما بتبعت غير keyup (keyCode 229) بدون input
  document.addEventListener('keyup', (e) => isField(e.target) && pending(e.target as HTMLInputElement) && sync(e.target as HTMLInputElement), true);
  const later = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fn, 30)));
  document.addEventListener(
    'click',
    (e) => {
      if (replaying) return;
      const target = e.target as Element | null;
      const btn = target?.closest('button, [role="button"], a[href], .pos-item') as HTMLElement | null;
      if (!btn || !last || !last.isConnected) return;
      const wasComposing = composing && document.activeElement === last;
      if (!wasComposing && !(dirty.has(last) && pending(last))) return;
      // الكبسة بتستنى لحتى توصل الكتابة
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = last;
      if (wasComposing) el.blur();
      sync(el);
      later(() => {
        sync(el);
        composing = false;
        if (!btn.isConnected) return;
        replaying = true;
        try {
          btn.click();
        } finally {
          replaying = false;
        }
      });
    },
    true,
  );
  // «Go/التالي» من الكيبورد نفسه (submit بدون كبسة زر)
  document.addEventListener(
    'submit',
    (e) => {
      if (replaying) return;
      const form = e.target as HTMLFormElement;
      const el = last && form.contains(last) ? last : null;
      if (!el || (!(dirty.has(el) && pending(el)) && !composing)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (composing) el.blur();
      sync(el);
      later(() => {
        sync(el);
        composing = false;
        if (!form.isConnected) return;
        replaying = true;
        try {
          form.requestSubmit();
        } finally {
          replaying = false;
        }
      });
    },
    true,
  );
}

/**
 * الجوال (أندرويد، كيبورد سامسونج وغيرو): الكيبورد بيضل «يركّب» الكلمة جوّاته (الاقتراحات والتصحيح التلقائي)
 * وما بيسلّمها للتطبيق لحد ما تخلص، فالبحث ما بيتفلتر من أول حرف والاسم بينمسح.
 * منقلّو للكيبورد «بلا اقتراحات وبلا تصحيح» على كل خانة كتابة، فبيسلّم كل حرف لحالو فوراً متل الكمبيوتر.
 * (الاقتراحات منعطيها نحنا من أسماء الزباين والمواد.)
 */
export function startPlainKeyboard(): void {
  const TEXT = new Set(['', 'text', 'search', 'tel', 'url', 'email']);
  const fix = (el: Element) => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    if (el instanceof HTMLInputElement && !TEXT.has(el.type)) return;
    if (el.dataset['plainKb']) return;
    el.dataset['plainKb'] = '1';
    el.setAttribute('autocomplete', 'off');
    el.setAttribute('autocorrect', 'off');
    el.setAttribute('autocapitalize', 'off');
    el.setAttribute('spellcheck', 'false');
  };
  const scan = (root: ParentNode) => root.querySelectorAll('input, textarea').forEach(fix);
  // كيبورد سامسونج (أندرويد): المسافة والحذف بيوصلوا كبسات (keydown) بس أحياناً ما بيعملوا شي بالخانة
  // («محمد عمرانوالصر» والحذف ميت). إذا الكبسة ما جابت تغيير خلال لحظة منعملها نحنا، فبتمشي بكل الأحوال
  // (وإذا اشتغلت لحالها ما منلمس شي).
  document.addEventListener(
    'keydown',
    (e) => {
      const ke = e as KeyboardEvent;
      const el = e.target;
      if (ke.ctrlKey || ke.altKey || ke.metaKey || ke.isComposing) return;
      const bs = ke.key === 'Backspace' || ke.keyCode === 8;
      const sp = ke.key === ' ' || ke.keyCode === 32;
      if (!bs && !sp) return;
      if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT.has(el.type))) || el.readOnly || el.disabled) return;
      const before = el.value;
      let moved = false;
      let done = false;
      const mark = () => (moved = true);
      // القرار مع رفع الزر (بعد ما الكبسة عملت شغلها إذا بتعمل)، أو بعد لحظة إذا ما إجا رفع
      const decide = () => {
        if (done) return;
        done = true;
        el.removeEventListener('beforeinput', mark);
        el.removeEventListener('input', mark);
        el.removeEventListener('keyup', decide);
        if (moved || ke.defaultPrevented || el.value !== before || document.activeElement !== el) return;
        if (sp) document.execCommand('insertText', false, ' ');
        else document.execCommand('delete');
      };
      el.addEventListener('beforeinput', mark);
      el.addEventListener('input', mark);
      el.addEventListener('keyup', decide);
      setTimeout(decide, 60);
    },
    true,
  );
  scan(document);
  new MutationObserver((muts) => {
    for (const m of muts)
      for (const n of m.addedNodes) {
        if (!(n instanceof Element)) continue;
        fix(n);
        scan(n);
      }
  }).observe(document.body, { childList: true, subtree: true });
  // احتياط: خانة انفتحت قبل ما يشوفها المراقب
  document.addEventListener('focusin', (e) => e.target instanceof Element && fix(e.target), true);
}

/**
 * الجوال (والآيفون خصوصاً): خانات الاقتراحات (<input list> + <datalist>) بتتصرّف غلط — الآيفون بيحط الاقتراحات
 * بشريط الكيبورد وأحياناً ما بيخلّي الزبون يكتب قيمة جديدة (متل تصنيف جديد للمادة).
 * منشيل الربط بالـdatalist ومنعرض الاقتراحات تحت الخانة بنفسنا: بتكتب أي شي، وبتكبس اقتراح إذا بدك.
 */
export function startMobileSuggestions(): void {
  let box: HTMLDivElement | null = null;
  let owner: HTMLInputElement | null = null;
  const close = () => {
    box?.remove();
    box = null;
    owner = null;
  };
  const setValue = (el: HTMLInputElement, v: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const options = (el: HTMLInputElement): string[] => {
    const id = el.dataset['list'];
    const dl = id ? document.getElementById(id) : null;
    return dl ? [...dl.querySelectorAll('option')].map((o) => o.value).filter(Boolean) : [];
  };
  const render = () => {
    if (!owner) return;
    const q = owner.value.trim();
    const all = [...new Set(options(owner))];
    const list = (q ? all.filter((o) => o.includes(q) && o !== q) : all).slice(0, 12);
    if (!list.length) {
      box?.remove();
      box = null;
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.className = 'm-suggest';
      // الكبسة على اقتراح ما بتسكّر الكيبورد قبل ما توصل
      box.addEventListener('mousedown', (e) => e.preventDefault());
      box.addEventListener('click', (e) => {
        const b = (e.target as Element).closest('button');
        if (b && owner) {
          setValue(owner, b.textContent ?? '');
          close();
        }
      });
    }
    box.replaceChildren(...list.map((o) => Object.assign(document.createElement('button'), { type: 'button', textContent: o })));
    if (!box.isConnected) owner.insertAdjacentElement('afterend', box);
  };
  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      const id = el.getAttribute('list');
      if (id) {
        el.dataset['list'] = id;
        el.removeAttribute('list');
      }
      if (!el.dataset['list']) return;
      if (owner !== el) close();
      owner = el;
      render();
    },
    true,
  );
  document.addEventListener('input', (e) => e.target === owner && render(), true);
  document.addEventListener('focusout', (e) => e.target === owner && setTimeout(() => document.activeElement !== owner && close(), 150), true);
}
