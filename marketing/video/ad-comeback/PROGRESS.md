# PROGRESS – ad-comeback («وزن رجع وأقوى»، عمودي 1080×1920، 54 ث)   (6/12/2026)
Phase: صاحب المشروع وافق عاللقطات والعيّنة ← الفيديو الكامل (Wazn-Ad-Comeback.mp4، −14 LUFS، <30MB)
الصوت: wazn_campaign_return_voiceover.mp3 من صاحب المشروع (53 ث)؛ وقت الكلمات بـ words.json (faster-whisper).
الأسلوب: نفس محرّك ad-smooth (بعد ما انرفض كتاب الـpop-up بـ Three.js). main.js = cat head.js body.js
  (head = محرّك ad-smooth، body = المحطات: hook، البيع، المخزون، التنبيهات، الديون، الربح، الكاشير، الأجهزة، بدون نت/مشفّر، +150 محل، الخاتمة والأرقام).
التقاط الشاشات: _adx_setup.mts (معالج الشركة الجديد) + cap.mts (جوال) + cap2.mts (desk.png كمبيوتر عربي) + cap3.mts (التنبيهات: minStock=60 ← alerts.png/json)
  على www:8790 (MIZAN_TEST_BUILD=1 npx vite build -c vite.mobile.config.ts)، والنتيجة بـ shots/ (مش بـ git) و data.js.
تشغيل: node_modules فيه playwright + sharp. معاينة: node prev.mjs prev 0.5 <t...> ثم python3 sheet.py prev s.jpg <t...>
  صوت: python3 music.py mix.wav vo.mp3 54 ؛ رندر: node render.mjs full.mp4 0 54 1 10 ؛ دمج: ffmpeg -b:v 3800k + loudnorm=I=-14.
