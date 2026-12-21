# PROGRESS – ad-arab60 (إعلان الوطن العربي 60 ثانية)   (updated 2026-12-21)
Phase: final
Done:
- الصوت: assets/vo/vo.wav (من صاحب المشروع)، التوقيتات plan/transcript.json.
- لقطات حقيقية بعملات 6 مدن (cities.mts) + ماركت بالريال (cap*.mts) — الصور مش بـ git (shots/).
- المشاهد src/body_scenes.js (المحرك من ad-comeback)، الموسيقى src/music.py (النزلة عند «وزن» 21.92).
- رندر كامل: out/Wazn-Arab-60s.mp4
Open issues:
- الصوت بيقول «وزن دات كوم» (53.8–54.6) والشاشة waznsy.com — لازم تتسجل الجملة من جديد.
Build: cat head.js body_helpers.js body_scenes.js > main.js ; node render.mjs part.mp4 <from> <to> 1 6 ; python3 music.py mix.wav vo.wav 60
