# word timestamps for every episode voice: python3 -I transcribe.py <vo dir>
import sys, json, pathlib, subprocess
import numpy as np
from faster_whisper import WhisperModel
d = pathlib.Path(sys.argv[1])
m = WhisperModel('small', device='cpu', compute_type='int8')
for f in sorted(d.glob('ep0*.mp3')):
    out = f.with_suffix('.json')
    if out.exists(): continue
    pcm = np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',str(f),'-ac','1','-ar','16000','-f','s16le','-'],capture_output=True,check=True).stdout, np.int16).astype(np.float32)/32768
    segs, _ = m.transcribe(pcm, language='ar', word_timestamps=True, vad_filter=False)
    words = [{'w': w.word.strip(), 's': round(w.start, 2), 'e': round(w.end, 2)} for s in segs for w in s.words]
    out.write_text(json.dumps(words, ensure_ascii=False), encoding='utf-8')
    print(f.name, len(words), flush=True)
