# نظام وزن (Wazn OS)

نظام لينكس (Ubuntu 24.04) مقصوص وملبّس وزن، لشاشات الكاشير واللابتوبات:
بيقلع على وزن مباشرة بشاشة كاملة، وتحت شريط صغير (الواي فاي، الطابعة، الكيبورد عالشاشة، الإيقاف).

- البناء على GitHub Actions: ادفع فرع `build/waznos-<أي شي>` ← `.github/workflows/build-waznos.yml`
  بيبني نسخة لينكس من البرنامج (`electron-builder --linux dir`) وبعدين `waznos/build-iso.sh` بيعمل
  ISO (BIOS + UEFI مع Secure Boot عن طريق shim وgrub الموقّعين من Ubuntu) وبيحطه بـ Release `waznos-<رقم>`.
- التجربة بدون مسح ويندوز: الـISO على فلاشة (Rufus بوضع ISO، مع «Persistent partition» لحفظ البيانات)،
  وبتقلع منها. ويندوز ما بينلمس.
- بصمة الترخيص: خدمة `wazn-machine-id` بتكتب `/etc/wazn-machine-id` من رقم اللوحة الأم (product_uuid)،
  فالبصمة ثابتة بين الإقلاعات (`/etc/machine-id` بالـlive بيتغيّر كل مرة). `license.ts` بيقراها أول شي.
- الملفات: `skel/` = إعدادات المستخدم (openbox، tint2، startx)، `files/` = ملفات النظام.
