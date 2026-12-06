# PROGRESS – ad-turkish (إعلان وزن التركي، عمودي 1080×1920، 58 ث)   (6/12/2026)
Phase: صاحب المشروع وافق عاللقطات («عجبني كمل») ← الفيديو الكامل Wazn-Ad-Turkish.mp4
الصوت: wazn_turkish_campaign_voiceover.mp3 (56.7 ث)؛ وقت الكلمات words.json (faster-whisper، tr).
الفكرة: نفس محرّك ونفس مشاهد ../ad-comeback، بس الوقت متمطّط على الصوت التركي: tmap.json = [وقت تركي، وقت المخطط العربي]
  و M(t) بأول body.js (render/motion بيلفّوا state(M(t)))، والكلمات w(txt, وقتها بالتركي). music.py بيقلب المؤثرات بـ INV.
الشاشات: _setup_tr.mts (wazn.lang=tr + عملة TRY + T() = الترجمة من i18n/tr) + cap.mts/cap2.mts/cap3.mts ← shots/ (مش بـ git) + data.js.
الخط: Alexandria latin-ext للحروف التركية و₺. الاتجاه ltr للنصوص والتاغات.
رندر: 3 أجزاء بالتوازي (render.mjs 0-20 / 20-40 / 40-58) + concat + ffmpeg 3600k + loudnorm −14.
