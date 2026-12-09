# بوسترات «وزن السحابي» (5): الوكيل بيشرحها للزبون. python3 gen-svc.py ثم node svc-shots-png.mjs
import re
src = open('cloud-g1.html').read()
head = src[:src.index('<body>')].replace('</style>', '.phone{max-height:800px}.big .step{padding:34px 30px;margin-top:22px}.big .step b{font-size:38px}.big .step p{font-size:27px}</style>')
FOOT = '''<div class="foot"><div class="site">waznsy.com</div><div class="wa">دعم الوكلاء (واتساب)<b>+963 968 037 609</b></div></div>'''
def page(n, h1, lead, body, tip=''):
    t = f'<div class="tip">{tip}</div>' if tip else ''
    return head + f'''<body><div class="wrap">
<div class="top"><div class="brand"><img src="logo.png" alt=""><div><b>وزن</b><small>برنامج المحاسبة وإدارة المحلات</small></div></div><div class="badge">وزن السحابي {n}/5</div></div>
<h1 style="font-size:58px">{h1}</h1><p class="lead">{lead}</p>
{body}{t}{FOOT}</div></body></html>'''
def phone(img, notes, tip=''):
    ns = ''.join(f'<div class="n"><i>{i+1}</i><b>{x}</b></div>' for i, x in enumerate(notes))
    return f'<div class="g"><div class="phone"><img src="cloud-shots/{img}" alt=""></div><div class="side">{ns}</div></div>'
P = []
P.append(page(1, 'محلك <span>كامل على الإنترنت</span>', 'نظام وزن الكامل شغّال على سيرفر آمن: <b>بدون جهاز رئيسي، وبدون تنزيل</b>.',
 '<div class="steps big" style="display:block">' + ''.join(f'<div class="step"><div class="no">✓</div><div><b>{a}</b><p>{b}</p></div></div>' for a, b in [
  ('بدون كمبيوتر شغّال', 'بياناتك على السيرفر دايماً. أطفي الكمبيوتر والجوال، ومحلك بيضل متاح.'),
  ('من أي جهاز وبأي وقت', 'جوال، تابلت، كمبيوتر: بتفتح المتصفح وبتدخل. بدون برنامج ولا تنصيب.'),
  ('كل الموظفين مع بعض', 'كل واحد باسمو وصلاحياتو، والفواتير بتظهر عند الكل خلال ثواني.'),
  ('نفس برنامج وزن', 'نفس الفواتير والمخزون والديون والتقارير، ما في شي ناقص.')]) + '</div>'))
P.append(page(2, 'كيف <span>بيفتحها الوكيل</span>', 'من لوحتك، بدقيقتين وبدون ما تتواصل مع الشركة.',
 '''<div class="mock" style="margin-top:26px"><div class="row"><span>محل الأمل</span><span class="btn hot">وزن سحابي</span></div><div class="row"><span>مركز النور</span><span class="btn">وزن سحابي</span></div><h4>اختار المدة</h4><div class="chips"><span>شهري</span><span class="on">3 أشهر</span><span>6 أشهر</span><span>سنوي</span></div><h4>بيانات الدخول</h4><div class="chips"><span>معرّف الشركة: al-amal</span><span>اسم المالك</span><span>كلمة السر</span></div><div class="go">فتح</div></div>
<div class="side" style="margin-top:22px"><div class="n"><i>1</i><b>افتح لوحتك ← زباينك، واكبس <em>«وزن سحابي»</em> جنب اسم الزبون</b></div><div class="n"><i>2</i><b>اكتب <em>معرّف الشركة</em> (إنكليزي) واسم المالك وكلمة سر، واختار المدة</b></div><div class="n"><i>3</i><b>كبس <em>«فتح»</em> وبتنفتح شركتو فوراً. سلّمو الاسم وكلمة السر</b></div></div>'''))
P.append(page(3, 'كيف <span>بيدخل الزبون</span>', 'بيفتح الرابط من أي متصفح، بدون تنزيل أي تطبيق.',
 phone('svc-login.png', ['افتح <em>waznsy.com/app</em> بالمتصفح', 'اختار <em>«دخول وزن السحابي»</em>', 'اكتب معرّف الشركة واسم المستخدم وكلمة السر، واكبس <em>«دخول»</em>'], ), 'بالآيفون: <b>مشاركة ← إضافة إلى الشاشة الرئيسية</b> وبيصير متل التطبيق.'))
P.append(page(4, 'شغل المحل <span>من كل مكان</span>', 'بيع وفواتير وديون وتقارير: كلها من المتصفح، والتغييرات بتوصل لكل الأجهزة.',
 phone('svc-home2.png', ['<em>الموظف</em> بيبيع من الكاشير', '<em>المالك</em> بيشوف الفاتورة من جوالو بثواني', 'الصلاحيات: كل موظف بيشوف بس اللي <em>سمحتلو</em> فيه'])))
P.append(page(5, 'أمان <span>وراحة بال</span>', 'بيانات الزبون محفوظة دايماً، حتى لو خلص الاشتراك.',
 '<div class="steps big" style="display:block">' + ''.join(f'<div class="step"><div class="no">✓</div><div><b>{a}</b><p>{b}</p></div></div>' for a, b in [
  ('حماية الدخول', 'بعد 5 محاولات غلط بينقفل الدخول ربع ساعة، وكل محاولة بتنسجّل.'),
  ('نسخ احتياطية', 'بياناتك بنسخ احتياطية على السيرفر، وبتقدر تصدّر نسخة كاملة بأي وقت.'),
  ('انتهى الاشتراك؟ بياناتك بخير', 'بيصير الحساب «للقراءة بس»: بتشوف كل شي وبتطبع، وبس ما بتعدّل. جدّد وبيرجع كامل.'),
  ('تجديد سهل', 'من الوكيل أو من الشركة، والتمديد بينضاف على آخر تاريخ.')]) + '</div>'))
for i, p in enumerate(P, 1):
    open(f'svc-g{i}.html', 'w').write(p)
