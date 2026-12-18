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
- **الطابعات** (بدون تعريفات يدوية): الـISO فيه CUPS + `printer-driver-all` + `foomatic-db-compressed-ppds` + `openprinting-ppds`
  (HP/Canon/Epson/Brother/Samsung/Kyocera...) + `ipp-usb`/`avahi-daemon`/`cups-browsed` (طابعات حديثة بلا تعريف وطابعات الشبكة).
  طابعات الإيصالات الحرارية (ESC/POS): تعريف وزن نفسو = `files/usr/lib/cups/filter/rastertowazn` (بايثون، بيقرا CUPS raster عبر libcups
  بـ ctypes، بيبعت `GS v 0` بأشرطة 128 سطر، بيقص الأطراف بالنص إذا الصفحة أعرض من الطابعة متل تعريف ويندوز، بيشيل الأبيض
  فوق وتحت، وبيقص الورق `GS V`) + `files/usr/share/ppd/wazn/wazn-receipt-80.ppd` (576 نقطة) و`-58.ppd` (384)، 203dpi، مقاس حر،
  وخيارات القص/التغذية/الدرج (`WaznCut`, `WaznCutWhen`, `WaznFeed`, `WaznDrawer`).
  التعريف التلقائي: `wazn-printers scan` (من `wazn-printers.service` بالإقلاع، ومن udev `61-wazn-printers.rules` لما تنشبك طابعة USB):
  كل `usb://` جديد ← إذا اسمو/device-id فيه ESC/POS أو POS-80 أو Xprinter... = إيصالات بتعريف وزن (58 إذا الموديل فيه 58)، وغيرها
  `lpinfo --device-id`/`--make-and-model` (أول تعريف مش raw). الأولى بتصير الافتراضية. كمان `add-ip`، `default`، `width`، `remove`، `list`.
  بالبرنامج: لوحة النظام ← «الطابعات» (`OsPrinters` بـ `WaznOsBar.tsx` ← `os:printer*` بـ `waznos.ts`، عبر `sudo -n wazn-printers`)
  فيها تجربة (`printTestReceipt` بـ `main/index.ts`)، افتراضية، 80/58، حذف، وطابعة إيصالات عالشبكة (socket://IP:9100).
  انجرّب هون: CUPS حقيقي + طابعة `file://` ← فكّ أوامر ESC/POS لصورة (عربي مزبوط، 576 نقطة، قص)، وطابعات USB وهمية لـ `scan`.
  التحديث من جوّا البرنامج بيجيب الفلتر والتعريفات والسكربتات (`post-update.sh` بيفعّل الخدمة وبيعيد تشغيل cups)؛ الحزم الجديدة بس مع ISO جديد.

## التنصيب عالقرص (من waznos-11)
- زر النظام ← «الجهاز» ← «تنصيب نظام وزن عالجهاز» (بيطلع بس إذا شغّال من الفلاشة: `boot=casper` وما في `/etc/wazn-installed`).
- `wazn-install disks` (الأقراص ≥ 8GB، بلا قرص الفلاشة) و`wazn-install run /dev/sdX keep` (root عبر sudoers): GPT (BIOS boot 1M + EFI 512M + ext4)، نسخ `filesystem.squashfs` (unsquashfs، وإلا mount loop + tar)، fstab بالـUUID، حساب `wazn` بلا كلمة سر، نقل `/home/wazn` (بيانات وزن) واتصالات الواي فاي والطابعات، initramfs، grub BIOS + UEFI (shim، `--removable` كمان). التقدّم `P <نسبة> <نص>`، الغلط `E <نص>`، السجل `/var/log/wazn-install.log`.
- بدو بالـISO: grub-pc-bin، grub-efi-amd64-bin/-signed، shim-signed، dosfstools، squashfs-tools (waznos-10 وأقدم ما فيهن، فالزر بيقول «بدو نسخة أحدث من الفلاشة»).
- تجربة بالمحاكي: qemu بنواة الـISO مع `systemd.run=` وقرص تاني ext4 فيه السكربت و`WAZN_MEDIUM`/`WAZN_HOME` (التفاصيل بتاريخ الجلسة 18/12/2026).

## الشاشة والوقت والجهاز
- `wazn-sys` (root): `tz <Area/City>`، `ntp on|off`، `time "YYYY-MM-DD HH:MM"`، `brightness [1-100]` (`/sys/class/backlight`، بينحفظ وبيرجع بالإقلاع `wazn-brightness.service`).
- اتجاه الشاشة: xrandr + مصفوفة اللمس (`ROTATION_MATRIX`)، بينحفظ بـ `~/.wazn-display.sh` (autostart) و`~/.wazn-touch.sh`.
- «دعم عن بعد»: RustDesk (بينزل وقت بناء الـISO، مطفي لحد ما ينكبس الزر).
- لوحة النظام بوزن بتبويبات: الشبكة (مع IP الجهاز) / الطابعات / الشاشة والوقت / الجهاز (المساحة والذاكرة، التنصيب، الدعم، الإطفاء).
