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
- اللمس: شاشات اللمس بدرايفر evdev (`files/etc/X11/xorg.conf.d/99-wazn-touch.conf`، كمان اللي بتتعرّف tablet متل eGalax)،
  وزر «معايرة اللمس» بلوحة النظام ← `os:calibrate` ← `wazn-touch-calibrate` (xinput_calibrator، 4 نقاط) بيحفظ
  `~/.wazn-touch.sh` وبينطبق كل إقلاع من `autostart` (بدها «persistent» لتنحفظ). السهم بيختفي وقت اللمس (`unclutter --hide-on-touch`).
  نافذة الطابعات إلها زر تسكير (`titleLayout` LC) وما بتنفتح مرتين.
