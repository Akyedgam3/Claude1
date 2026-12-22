# PROGRESS – ad-syria30 (إعلان سوريا المحلي 30 ث، عمودي)   (updated 2026-12-22)
Phase: stills (بانتظار موافقة صاحب المشروع على الصور الثابتة plan/stills-v1.jpg)
Done:
- الصوت: assets/vo/vo.wav (ElevenLabs من برومبتنا، 28.3 ث)، التوقيتات plan/transcript.json.
- لقطات حقيقية بالليرة (cap*.mts على www:8790، cur SYP) — الصور بالـ scratchpad sy30/shots مش بـ git.
- المشاهد src/body_scenes.js (محرّك ad-arab60): هوك الديون ← لوغو أخضر ← البيع/الفاتورة ← المخزون ← الربح ← الديون والمطالبة الجماعية ← الأجهزة والعملات ← 7 أيام ← كرت الوكلاء ونقاط البيع (من /api/contacts) + أرقامنا.
Next step: بعد «تمام»: music.py (نزلة عند «وزن» 5.54) ثم رندر 30 ث ودمج الصوت −14 LUFS.
Notes: رقم زاجل +352 (لوكسمبورغ) متل ما باللوحة.
Build: cat head.js body_helpers.js body_scenes.js > main.js ; node prev.mjs prev 0.5 <t…> ; node render.mjs out.mp4 0 30 1 6
