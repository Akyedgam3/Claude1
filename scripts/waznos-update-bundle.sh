#!/bin/bash
# ملف تحديث نظام وزن (WaznOS-update.tar.gz): البرنامج (app.asar لينكس) + ملفات النظام + إعدادات المستخدم.
# الشاشات اللي عليها Wazn OS بتنزّلو وبتركّبو من جوّا البرنامج (wazn-os-update) بدل ISO جديد.
# الاستعمال: scripts/waznos-update-bundle.sh <ملف الناتج>   (بعد npm run build)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(realpath -m "$1")
VERSION=$(node -p "require('./package.json').version")
if grep -q MCowBQYDK2VwAyEAWu46 out/main/index.js; then echo "خطأ: مفتاح التطوير موجود بالنسخة!"; exit 1; fi
rm -rf dist-linux
npx electron-builder --linux dir --x64 --publish never -c.directories.output=dist-linux >/dev/null
T=$(mktemp -d)
cp dist-linux/linux-unpacked/resources/app.asar "$T/"
[ -d dist-linux/linux-unpacked/resources/app.asar.unpacked ] && cp -a dist-linux/linux-unpacked/resources/app.asar.unpacked "$T/"
cp -a waznos/files "$T/files"
cp -a waznos/skel "$T/skel"
cp waznos/post-update.sh "$T/post.sh"
echo "$VERSION-update" > "$T/version"
tar -czf "$OUT" -C "$T" --owner=0 --group=0 .
rm -rf "$T" dist-linux
ls -la "$OUT"
