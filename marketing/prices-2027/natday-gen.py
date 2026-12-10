# لوحات باقات الوكلاء بخصم العيد الوطني 30%: python3 natday-gen.py ← packages-natday-{phone,cloud}.html
import re
T = open('packages-natday.html', encoding='utf-8').read()
head = T[:T.index('<div class="grid">')]
tail = T[T.index('<div class="notes">'):]
def m(x):
    s = f'{x:,.2f}'
    return '$' + (s[:-3] if s.endswith('.00') else s)
PK = [('انطلاقة', 10, 0, None), ('فضّي', 25, 2, None), ('ذهبي', 50, 5, 'best'), ('ماسي', 100, 12, None)]
def make(out, badge, h1, lead, unit, a, l, ra, rl, notes, D=0.7):
    da, dl, dra, drl = round(a * D, 2), round(l * D, 2), round(ra * D, 2), round(rl * D, 2)
    cards = []
    for nm, n, bonus, best in PK:
        cnt = unit[0] if n == 10 else unit[1]
        b = f'<span class="bonus">+ {bonus} ببلاش</span>' if bonus else '<span class="bonus none">أقل باقة</span>'
        cards.append(f'''    <div class="pk{' best' if best else ''}">{'<span class="ribbon">الأكتر طلباً</span>' if best else ''}
      <div class="nm">{nm}</div>
      <div class="cnt">{n}<small>{cnt}</small></div>
      {b}
      <div class="pr"><div><span>سنوي{'<s>'+m(n*a)+'</s>' if D < 1 else ''}</span><b>{m(n*da)}</b></div><div><span>دائم{'<s>'+m(n*l)+'</s>' if D < 1 else ''}</span><b>{m(n*dl)}</b></div></div>
      <div class="win">ربحك: سنوي <b>{m((n+bonus)*dra - n*da)}</b> · دائم <b>{m((n+bonus)*drl - n*dl)}</b></div>
    </div>''')
    h = head.replace('باقات الوكلاء · عرض العيد الوطني', badge)
    h = re.sub(r'<h1>.*?</h1>', h1, h, flags=re.S)
    h = re.sub(r'<p class="lead">.*?</p>', f'<p class="lead">{lead}</p>', h, flags=re.S)
    t = re.sub(r'<div class="notes">.*?</div>\n\n', '<div class="notes">\n' + ''.join(f'    <div><span>{x}</span></div>\n' for x in notes(da, dl, dra, drl)) + '  </div>\n\n', tail, flags=re.S)
    open(out, 'w', encoding='utf-8').write(h + '<div class="grid">\n' + '\n'.join(cards) + '\n  </div>\n\n  ' + t)
P = lambda x: m(x)[1:] + '$'
make('packages-natday-phone.html', 'باقات الوكلاء: الجوال · عرض العيد الوطني',
     '<h1>باقات <span>الجوال</span> بخصم <span><bdi dir="ltr">30%</bdi></span></h1>',
     'نسخة الجوال لحالها (أندرويد وآيفون) بنص سعرها، وأرخص بـ <bdi dir="ltr">30%</bdi> بمناسبة العيد الوطني.',
     ('أكواد', 'كود'), 30, 45, 59.99, 89.99,
     lambda a, l, ra, rl: [f'كود الجوال للوكيل: <b>سنوي {P(a)} · دائم {P(l)}</b>، وبتبيعه بسعر العرض <b>{P(ra)} و{P(rl)}</b> بالضبط.',
                           'كل كود بيفعّل وزن على جوال واحد بس (ما بيشتغل عالكمبيوتر). الأكواد المجانية من نفس النوع.',
                           'العرض لفترة محدودة. الشهري و3 و6 أشهر بالطلب بنفس الخصم. الدفع مسبق، والرصيد ما بينرد.'])
make('packages-natday-cloud.html', 'باقات الوكلاء: عن بعد · عرض العيد الوطني',
     '<h1>الاتصال عن بعد بخصم <span><bdi dir="ltr">30%</bdi></span></h1>',
     'كل اشتراك بنص سعره، وأرخص بـ <bdi dir="ltr">30%</bdi> بمناسبة العيد الوطني.',
     ('اشتراكات', 'اشتراك'), 20, 39.50, 39.99, 79,
     lambda a, l, ra, rl: [f'الاشتراك للوكيل: <b>سنوي {P(a)} · دائم {P(l)}</b>، وبتبيعه بسعر العرض <b>{P(ra)} و{P(rl)}</b> بالضبط.',
                           'بتفعّله لزبونك من لوحتك بكبسة، والتجديد بينضاف على آخر تاريخ. <b>الدائم بيفعّل أي مدة.</b>',
                           'العرض لفترة محدودة. الشهري و3 و6 أشهر بالطلب بنفس الخصم. الدفع مسبق، والرصيد ما بينرد.'])

make('packages-phone.html', 'باقات الوكلاء: الجوال',
     '<h1>باقات <span>الجوال</span> للوكلاء</h1>',
     'نسخة الجوال لحالها (أندرويد وآيفون) بنص سعرها الرسمي.',
     ('أكواد', 'كود'), 29.995, 44.995, 59.99, 89.99,
     lambda a, l, ra, rl: [f'كود الجوال للوكيل: <b>سنوي {P(a)} · دائم {P(l)}</b>، وبتبيعه بالسعر الرسمي <b>{P(ra)} و{P(rl)}</b> بالضبط.',
                           'كل كود بيفعّل وزن على جوال واحد بس (ما بيشتغل عالكمبيوتر). الأكواد المجانية من نفس النوع.',
                           'الشهري و3 و6 أشهر بالطلب. الدفع مسبق، والرصيد ما بينرد.'], D=1)
