# PROGRESS – ad-lite (إعلان «وزن المبسّط» الأول، عمودي 1080×1920، 46 ث)   (2026-12-28)
Phase: DONE — Wazn-Lite-Ad.mp4 (scratchpad/lite، 46 ث، 23.9MB، −14.4 LUFS) انبعت لصاحب المشروع
VO: assets/vo/vo_v2_slow.mp3 (40.8 ث)، وقت الكلمات plan/words.json. الخاتمة 40.6–46: الوكلاء (plan/agents.json من /api/contacts) + 609/891 + waznsy.com.
المحرّك: نفس ad-syria30 (head.js + body_helpers.js + body_scenes.js ← main.js). اللقطات حقيقية بنسخة الجوال بترخيص lite (src/cap.mts، feed تجريبي بـ www/test-feed.txt):
  `npx tsx marketing/video/ad-lite/src/cap.mts <scratch>/shots full` ثم `... lite`، بعدين `python3 src/mkdata.py <scratch>`.
الشغل بالـ scratchpad/lite (node_modules من sy30). معاينة: node prev.mjs prev 0.5 <t…> ; python3 sheet.py prev out.jpg <t…>
Next step: بعد «تمام»: music.py (نفس ad-syria30، ducking تحت الصوت، نزلة عند 11.6 «وزن») ← رندر 4 أجزاء ← دمج −14 LUFS.
