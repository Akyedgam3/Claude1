# نظام وزن (Wazn OS)

نظام لينكس (Ubuntu 24.04) مقصوص وملبّس وزن، لشاشات الكاشير واللابتوبات:
بيقلع على وزن مباشرة (بدون قائمة: Esc/Shift وقت الإقلاع بتطلّعها) بشاشة شعار وزن (plymouth `wazn`)، وما في غير وزن
عالشاشة: لا شريط ولا قوائم ولا اختصارات. الواي فاي وكيبورد اللمس (`TouchKeyboard.tsx`، الكبسات بـ `sendInputEvent`) والطابعات وإعادة التشغيل والإطفاء = زرّين
بزاوية وزن نفسه (`components/WaznOsBar.tsx` ← `os:*` بـ `src/main/waznos.ts`، بيطلعوا بس إذا في `/etc/wazn-os-version`).
الصلاحيات بدون كلمة سر بـ `files/etc/polkit-1/rules.d/50-wazn.rules`.

- البناء على GitHub Actions: ادفع فرع `build/waznos-<أي شي>` ← `.github/workflows/build-waznos.yml`
  بيبني نسخة لينكس من البرنامج (`electron-builder --linux dir`) وبعدين `waznos/build-iso.sh` بيعمل
  ISO (BIOS + UEFI مع Secure Boot عن طريق shim وgrub الموقّعين من Ubuntu) وبيحطه بـ Release `waznos-<رقم>`.
- التجربة بدون مسح ويندوز: الـISO على فلاشة (Rufus بوضع ISO، مع «Persistent partition» لحفظ البيانات)،
  وبتقلع منها. ويندوز ما بينلمس.
- بصمة الترخيص: خدمة `wazn-machine-id` بتكتب `/etc/wazn-machine-id` من رقم اللوحة الأم (product_uuid)،
  فالبصمة ثابتة بين الإقلاعات (`/etc/machine-id` بالـlive بيتغيّر كل مرة). `license.ts` بيقراها أول شي.
- الملفات: `skel/` = إعدادات المستخدم (openbox، startx)، `files/` = ملفات النظام.
- اللمس: زر «معايرة اللمس» بلوحة النظام = شاشة جوّا وزن (`TouchCalibrate` بـ `WaznOsBar.tsx`): 4 نقاط، والتصحيح
  (`correction` بـ `src/main/waznos.ts`، affine بالمربعات الصغرى، بيقبل المقلوب والمبدّل) بيضرب بـ «Coordinate Transformation Matrix»
  لكل جهاز لمس (pointer بوضع Absolute) عبر xinput، وبينحفظ بـ `~/.wazn-touch.sh` وبينطبق كل إقلاع من `autostart` (بدها «persistent»).
  السهم: `os:mouse` (`hasMouse`: pointer نسبي مش كيبورد) كل 4 ثواني، وبلا ماوس `body.wos-nocursor` بيخفيه.
  نافذة الطابعات إلها زر تسكير (`titleLayout` LC) وما بتنفتح مرتين.
- التحديث بدون ISO جديد: كل Release فيه `WaznOS-update.tar.gz` (`scripts/waznos-update-bundle.sh` من `publish-release.sh`:
  app.asar لينكس + `files/` + `skel/`، حوالي 16 ميغا، وعلى waznsy.com/dl). زر التحديث بوزن (`app:openUpdate` ← `osUpdate`)
  بينزّلو من نفس مكان ملف التنصيب بالقائمة الموقّعة (وإلا GitHub) وبيشغّل `sudo -n wazn-os-update` (`sudoers.d/wazn-update`)،
  وبعدين البرنامج بيطلع وwazn-loop بيفتحو بالنسخة الجديدة. بدها «persistent» (صار بالخيار الأساسي بـ grub). الـISO لازم بس للمرة الأولى.
