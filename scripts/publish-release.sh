#!/bin/bash
# يبني ملف التنصيب لويندوز وينشره كـ Release على Akyedgam3/mizan-updates.
# الاستعمال: scripts/publish-release.sh [ملف_ملاحظات.md]
# النسخة من package.json. ما بيحتاج wine (scripts/eb-nowine.cjs).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(pwd)
VERSION=$(node -p "require('./package.json').version")
NOTES=${1:-}
# مسار مطلق: السكربت بيفوت على مستودع التحديثات قبل ما ينسخ الملاحظات
[ -n "$NOTES" ] && NOTES=$(realpath "$NOTES")
UPDATES=${UPDATES_DIR:-/home/user/mizan-updates}

# ما في داعي لـ wine: scripts/eb-nowine.cjs بيستخرج برنامج إزالة التنصيب بـ JavaScript (wine بيوقع ببعض البيئات)

# مفتاح غوغل درايف (مستثنى من git) لازم يكون موجود، وإلا النسخ على درايف ما بيشتغل بالنسخة المنشورة
[ -s keys/gdrive-client.json ] || { echo "خطأ: keys/gdrive-client.json ناقص (سر Google Drive). اطلبه من صاحب المشروع قبل النشر."; exit 1; }
rm -rf dist dist32 out
npm run build >/dev/null
# نسخة البيع ما لازم يكون فيها مفتاح التطوير أبداً
if grep -q MCowBQYDK2VwAyEAWu46 out/main/index.js; then echo "خطأ: مفتاح التطوير موجود بالنسخة!"; exit 1; fi
CSC_IDENTITY_AUTO_DISCOVERY=false node scripts/eb-nowine.cjs --win nsis --x64 --publish never >/dev/null
ls -la dist/Wazn-Setup.exe
# نسخة 32 بت للأجهزة القديمة (ويندوز 10 32 بت)، نفس الكود بس Electron ia32
rm -rf dist32
CSC_IDENTITY_AUTO_DISCOVERY=false node scripts/eb-nowine.cjs --win nsis --ia32 --publish never -c.directories.output=dist32 '-c.nsis.artifactName=Wazn-Setup-32bit.${ext}' >/dev/null
ls -la dist32/Wazn-Setup-32bit.exe
# تحديث نظام وزن (شاشات الكاشير): بيتركّب من جوّا البرنامج بدل ISO جديد
scripts/waznos-update-bundle.sh dist/WaznOS-update.tar.gz
# نسخة ويندوز 7 و8 (Electron 22، آخر نسخة بتشتغل عليهن): نفس الكود ببناء WAZN_LEGACY=1 (عملية رئيسية CJS + بدائل Node 16)
rm -rf out distw7 distw7-32
WAZN_LEGACY=1 npx electron-vite build >/dev/null
if grep -rq MCowBQYDK2VwAyEAWu46 out/main; then echo "خطأ: مفتاح التطوير موجود بنسخة ويندوز 7!"; exit 1; fi
W7=(-c.electronVersion=22.3.27 -c.extraMetadata.main=out/main/index.cjs)
CSC_IDENTITY_AUTO_DISCOVERY=false node scripts/eb-nowine.cjs --win nsis --x64 --publish never "${W7[@]}" -c.directories.output=distw7 '-c.nsis.artifactName=Wazn-Setup-Win7.${ext}' >/dev/null
CSC_IDENTITY_AUTO_DISCOVERY=false node scripts/eb-nowine.cjs --win nsis --ia32 --publish never "${W7[@]}" -c.directories.output=distw7-32 '-c.nsis.artifactName=Wazn-Setup-Win7-32bit.${ext}' >/dev/null
ls -la distw7/Wazn-Setup-Win7.exe distw7-32/Wazn-Setup-Win7-32bit.exe

# فرع مؤقت فوق main فيه الملف؛ الـ workflow بالمستودع العام بينشره وبيحذف الفرع
[ -d "$UPDATES/.git" ] || git clone --depth 1 https://github.com/Akyedgam3/mizan-updates "$UPDATES"
cd "$UPDATES"
git fetch -q --depth 1 origin main && git checkout -q -B upload-tmp FETCH_HEAD
mkdir -p release
cp "$OLDPWD/dist/Wazn-Setup.exe" release/
cp "$OLDPWD/dist32/Wazn-Setup-32bit.exe" release/
cp "$OLDPWD/distw7/Wazn-Setup-Win7.exe" "$OLDPWD/distw7-32/Wazn-Setup-Win7-32bit.exe" release/
cp "$OLDPWD/dist/WaznOS-update.tar.gz" release/
# تطبيق أندرويد موقّع لنفس النسخة (اختياري): WAZN_APK=/path/Wazn.apk — كل Release لازم يكون فيه Wazn.apk وإلا رابط الجوال بيخرب
[ -n "${WAZN_APK:-}" ] && cp "$WAZN_APK" release/Wazn.apk
# نسخ بالأسماء القديمة: روابط ميزان (1.2.4–1.2.8) ومعيار (1.2.3) بتضل شغالة
cp "$OLDPWD/dist/Wazn-Setup.exe" release/Mizan-Setup.exe
# نسخة باسم Miyar-Setup.exe كمان: روابط نسخة 1.2.3 (معيار) بتضل شغالة
cp "$OLDPWD/dist/Wazn-Setup.exe" release/Miyar-Setup.exe
if [ -n "$NOTES" ]; then cp "$NOTES" release/NOTES.md; else echo "وزن $VERSION" > release/NOTES.md; fi
git add release
git -c user.name="$(git -C "$OLDPWD" log -1 --format=%an)" -c user.email="$(git -C "$OLDPWD" log -1 --format=%ae)" commit -q -m "Upload installer $VERSION"
git push -q origin "+upload-tmp:refs/heads/upload/$VERSION"
git checkout -q main 2>/dev/null || git checkout -q -B main FETCH_HEAD
git branch -D -q upload-tmp
# رقم النسخة بالموقع ("النسخة X متوفرة الآن"): الموقع بينتشر لحالو مع الدفع (workflow: Deploy site)
git fetch -q --depth 50 origin main && git merge -q --ff-only FETCH_HEAD
echo "$VERSION" > tools/version.txt
python3 tools/build_site.py >/dev/null
# نسخة الويب للآيفون (الاتصال عن بعد) بنفس واجهة هالنسخة ← app/
(cd "$REPO" && npm run build:web >/dev/null)
if grep -rq MCowBQYDK2VwAyEAWu46 "$REPO/web-dist"; then echo "خطأ: مفتاح التطوير موجود بنسخة الويب!"; exit 1; fi
# ملفات النسخة اللي قبل بتضل (صفحة مفتوحة عالآيفون من قبل بتضل تلاقي أجزاءها)، والأقدم منها بتنحذف
mkdir -p app/assets
prev=$( [ -f app/.assets ] && cat app/.assets || ls app/assets )
find app -mindepth 1 -maxdepth 1 ! -name assets -exec rm -rf {} +
for f in app/assets/*; do
  n=$(basename "$f")
  [ -e "$REPO/web-dist/assets/$n" ] || grep -qxF "$n" <<<"$prev" || rm -f "$f"
done
cp -r "$REPO/web-dist/." app/
ls "$REPO/web-dist/assets" > app/.assets
git add -A app
git add tools/version.txt ./*.html
git -c user.name="$(git -C "$OLDPWD" log -1 --format=%an)" -c user.email="$(git -C "$OLDPWD" log -1 --format=%ae)" commit -q -m "الموقع: النسخة $VERSION" || true
git push -q origin main
echo "انرفع. بعد دقيقة: https://github.com/Akyedgam3/mizan-updates/releases/tag/v$VERSION"
