// مدخل نسخة الموبايل: أول شي الـ globals، بعدين نحمّل الملفات من IndexedDB، بعدين نشغّل «العملية الرئيسية» والواجهة.
import { finishIntro } from './intro';
import './shims/globals';
import { mountVfs, useVfsName } from './shims/fs';
import { startTraining, trainDbName, trainingGate, wantsTraining } from './training';
import { reloadForChunk, watchChunkErrors } from './chunk-reload';

watchChunkErrors();

async function boot() {
  try {
    // نسخة التدريب (دورات وزن): قاعدة بيانات لحالها لكل متدرب، وبدون رابط صالح ما بتفتح
    if (typeof __WAZN_WEB__ !== 'undefined' && __WAZN_WEB__ === true && wantsTraining()) {
      const tr = await startTraining();
      if (!tr || 'expired' in tr) {
        finishIntro(true);
        return trainingGate(!!tr);
      }
      useVfsName(trainDbName(tr.id));
      (globalThis as { __waznTraining?: unknown }).__waznTraining = tr;
    }
    await mountVfs();
    const { startHost } = await import('./host');
    await startHost();
    await import('../renderer/src/main');
    const { startTableCards, startImeCommit, startPlainKeyboard, startMobileSuggestions } = await import('../renderer/src/mobile-tables');
    startTableCards();
    (await import('../renderer/src/mobileLines')).applyLinesMode();
    startImeCommit();
    startPlainKeyboard();
    startMobileSuggestions();
    finishIntro();
  } catch (e) {
    if (reloadForChunk(e)) return;
    finishIntro(true);
    console.error(e);
    document.body.innerHTML = `<div style="padding:24px;font-family:sans-serif;direction:rtl"><h2>ما قدر وزن يشتغل</h2><pre style="white-space:pre-wrap">${String((e as Error)?.message ?? e)}</pre></div>`;
  }
}

void boot();
