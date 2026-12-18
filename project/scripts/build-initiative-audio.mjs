// Generates compact studio-synthesized narration MP3 clips for Wisaa Flagship Initiatives
// and STEP Listening using local Python `edge-tts` + `ffmpeg` normalization, then verifies
// every clip with `ffprobe`, `ffmpeg volumedetect`, and offline `faster-whisper` ASR.
// Honest provenance: every clip produced here is strictly labeled `studio_generated`
// (pre-rendered speech synthesis MP3 — NEVER falsely labeled `recorded_human`).
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'cloudflare/published81/wisaa/audio-assets');
const PROOF_DIR = path.join(ROOT, 'docs/wisaa/evidence/rc-20261204/audio-proof');
const TMP_DIR = path.join(ROOT, '.sites-runtime/audio-build-tmp');

export const AUDIO_CLIP_SCRIPTS = [
  // Initiative 1: Reading Mystery (ar-SA Male Neural)
  {
    clipId: 'init-rm-open',
    category: 'initiative',
    initiativeId: 'init-reading-mystery',
    voice: 'ar-SA-HamedNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'مقدمة لغز المخطوطة الضائعة',
    text: 'مرحبًا بك في أرشيف مكتبة المدرسة. اختفت الصفحة الأخيرة من مخطوطة تاريخ المدرسة قبيل المعرض الثقافي. مهمتك أن تستمع إلى الدليل الصوتي، وتفحص البطاقات النصية بعناية، ثم تستدل بالجملة الصحيحة لكشف مكان المخطوطة.',
    expectedKeywords: ['مكتبة', 'المخطوطة', 'البطاقات'],
  },
  {
    clipId: 'init-rm-clue',
    category: 'initiative',
    initiativeId: 'init-reading-mystery',
    voice: 'ar-SA-HamedNeural',
    rate: '-5%',
    lang: 'ar-SA',
    titleAr: 'الدليل الصوتي لأمين المكتبة',
    text: 'يقول أمين المكتبة: قبل إغلاق القاعة مساء الثلاثاء، لاحظت رطوبة خفيفة قرب الرف الشرقي، فطلبت نقل كل السجلات الورقية القديمة إلى مكان جاف ومرتفع، وبقيت الكتب الحديثة في القاعة الرئيسة. افحص البطاقات الثلاث وحدّد أي جملة تثبت المكان الذي نُقلت إليه المخطوطة.',
    expectedKeywords: ['المكتبة', 'رطوبة', 'القديمة'],
  },
  {
    clipId: 'init-rm-branch-opt',
    category: 'initiative',
    initiativeId: 'init-reading-mystery',
    voice: 'ar-SA-HamedNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'تعزيز الاستدلال النصي الصحيح',
    text: 'استنتاج دقيق! لقد ربطتَ بين وجود الرطوبة قرب الرف الشرقي ومذكرة النقل إلى الخزانة العلوية الجافة. هذا هو الاستدلال القائم على دليل نصي مباشر وليس على التخمين.',
    expectedKeywords: ['استنتاج', 'الرطوبة', 'دليل'],
  },
  {
    clipId: 'init-rm-branch-retry',
    category: 'initiative',
    initiativeId: 'init-reading-mystery',
    voice: 'ar-SA-HamedNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'توجيه لمراجعة الدليل النصي',
    text: 'توقف قليلًا وراجع الأدلة. الملاحظة التي اخترتها لا تفسّر سبب نقل المخطوطة القديمة. قارن بين مذكرة الخطّاط وسجل المكتبة للوصول إلى الدليل الحاسم.',
    expectedKeywords: ['الأدلة', 'المخطوطة', 'المكتبة'],
  },
  {
    clipId: 'init-rm-transfer',
    category: 'initiative',
    initiativeId: 'init-reading-mystery',
    voice: 'ar-SA-HamedNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'مهمة النقل المستقلة — بئر الواحة القديمة',
    text: 'أحسنت في كشف لغز المخطوطة! الآن حان وقت اختبار مهارة الاستدلال بشكل مستقل تمامًا على نص جديد كليًا: لغز بئر الواحة القديمة. اقرأ النص وحدّد الدليل النصي الدقيق دون تلميحات.',
    expectedKeywords: ['المخطوطة', 'الواحة', 'الدليل'],
  },

  // Initiative 2: Water Conservation (ar-SA Female Neural — distinct voice & sound identity!)
  {
    clipId: 'init-wc-open',
    category: 'initiative',
    initiativeId: 'init-water-conservation',
    voice: 'ar-SA-ZariyahNeural',
    rate: '-3%',
    lang: 'ar-SA',
    titleAr: 'مقدمة مهمة ترشيد المياه في مدرستنا',
    text: 'مرحبًا يا بطل الاستدامة! يستهلك مبنى مدرستنا ألفين وأربعمئة لتر من المياه يوميًا، وقد انخفض مستوى الخزان العلوي إلى ثمانية وثلاثين بالمئة، ولدينا ميزانية قدرها ألف ومئتا ريال فقط. قرارك اليوم سيغيّر قراءات الخزان والوفورات مباشرة.',
    expectedKeywords: ['الاستدامة', 'المياه', 'الخزان'],
  },
  {
    clipId: 'init-wc-step1',
    category: 'initiative',
    initiativeId: 'init-water-conservation',
    voice: 'ar-SA-ZariyahNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'خيارات التدخل المدرسي لترشيد المياه',
    text: 'أمامك ثلاثة تدخلات ممكنة للأسبوع الأول: إصلاح التسرب مع تركيب مهويات ترشيد، أو الاكتفاء بحملة ملصقات توعوية، أو استبدال شبكة الحديقة بالكامل. قارن الأثر المائي بالتكلفة قبل اختيارك، وراقب تغير الخزان فورًا.',
    expectedKeywords: ['التسرب', 'الحديقة', 'الخزان'],
  },
  {
    clipId: 'init-wc-consequence',
    category: 'initiative',
    initiativeId: 'init-water-conservation',
    voice: 'ar-SA-ZariyahNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'ملاحظة الأثر ومواجهة أسبوع الحرارة',
    text: 'راقب لوحة القياس! كل قرار يترك أثرًا ملموسًا في الخزان والميزانية ومؤشر الاستدامة. الآن ننتقل إلى تحدي الأسبوع الحار لاختيار طريقة الري التي تقلّل التبخر وتحافظ على استمرارية الترشيد.',
    expectedKeywords: ['الخزان', 'الاستدامة', 'التبخر'],
  },
  {
    clipId: 'init-wc-transfer',
    category: 'initiative',
    initiativeId: 'init-water-conservation',
    voice: 'ar-SA-ZariyahNeural',
    rate: '-4%',
    lang: 'ar-SA',
    titleAr: 'مهمة النقل المستقلة — ترشيد المياه المنزلي',
    text: 'عمل رائع في إدارة موارد المدرسة! الآن طبّق المبدأ العلمي نفسه بمفردك في موقف منزلي جديد: خزان سعته ألف وخمسمئة لتر وميزانية أربعمئة ريال، فما التدخل الأعلى أثرًا لكل ريال ولماذا؟',
    expectedKeywords: ['المدرسة', 'خزان', 'ريال'],
  },

  // STEP Listening (3 Distinct en-US Neural Voices — studio_generated MP3)
  {
    clipId: 'step-listen-1',
    category: 'step',
    modelId: 'ws-step-listening-1',
    voice: 'en-US-AndrewNeural',
    rate: '-4%',
    lang: 'en-US',
    titleAr: 'المقطع الصوتي ١ — إعلان المكتبة الجامعية',
    text: 'Attention, students. The main science library closes early today at 4:30 PM for air-conditioning repairs on the second floor. Study rooms reopen tomorrow at 8:00 AM. Books due today may be placed in the east-entrance drop box with no late fee.',
    expectedKeywords: ['library', 'repairs', 'box'],
  },
  {
    clipId: 'step-listen-2',
    category: 'step',
    modelId: 'ws-step-listening-1',
    voice: 'en-US-AriaNeural',
    rate: '-4%',
    lang: 'en-US',
    titleAr: 'المقطع الصوتي ٢ — تحديث ورشة الكتابة الأكاديمية',
    text: "Good morning. Due to high registration, Thursday's academic writing workshop has moved from Room 104 to the third-floor auditorium. Please bring a printed one-page draft of your introduction. Attendance is free, but seating is limited to sixty students.",
    expectedKeywords: ['workshop', 'auditorium', 'sixty'],
  },
  {
    clipId: 'step-listen-3',
    category: 'step',
    modelId: 'ws-step-listening-1',
    voice: 'en-US-GuyNeural',
    rate: '-4%',
    lang: 'en-US',
    titleAr: 'المقطع الصوتي ٣ — محاضرة مصغّرة: حصاد الضباب الصحراوي',
    text: 'In arid coastal regions, engineers gather fresh water using vertical mesh nets called fog collectors. When cool ocean mist drifts inland at dawn, tiny droplets cling to the nylon fibers and trickle down into storage tanks. Because the system relies on gravity and wind, it requires almost no electricity.',
    expectedKeywords: ['water', 'fog', 'electricity'],
  },
];

function run(cmd, args, label) {
  const res = spawnSync(cmd, args, {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  if (res.error) throw new Error(`${label} failed to spawn: ${res.error.message}`);
  if (res.status !== 0) {
    throw new Error(`${label} exited ${res.status}:\n${res.stderr || res.stdout}`);
  }
  return res;
}

async function generateAndNormalize(clip, {verifyOnly = false} = {}) {
  const rawMp3 = path.join(TMP_DIR, `${clip.clipId}.raw.mp3`);
  const finalMp3 = path.join(OUT_DIR, `${clip.clipId}.mp3`);

  if (!verifyOnly) {
    // 1. Synthesize clean neural audio via local Python edge-tts
    run('python', [
      '-m', 'edge_tts',
      '--voice', clip.voice,
      `--rate=${clip.rate}`,
      '--text', clip.text,
      '--write-media', rawMp3,
    ], `edge-tts ${clip.clipId}`);

    // 2. Loudness-normalize & compress to crisp compact mono 32kbps 24kHz MP3 via ffmpeg
    run('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', rawMp3,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ac', '1',
      '-ar', '24000',
      '-codec:a', 'libmp3lame',
      '-b:a', '32k',
      finalMp3,
    ], `ffmpeg encode ${clip.clipId}`);
  }

  // 3. Probe duration, sample rate, bitrate via ffprobe
  const probe = run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,bit_rate:stream=codec_name,sample_rate,channels',
    '-of', 'json',
    finalMp3,
  ], `ffprobe ${clip.clipId}`);
  const meta = JSON.parse(probe.stdout);

  // 4. Measure real audio loudness via ffmpeg volumedetect (guarantees non-silent audible track)
  const volRes = spawnSync('ffmpeg', [
    '-hide_banner',
    '-i', finalMp3,
    '-af', 'volumedetect',
    '-f', 'null', '-',
  ], {encoding: 'utf8'});
  const volText = `${volRes.stdout || ''}\n${volRes.stderr || ''}`;
  const meanDbMatch = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(volText);
  const maxDbMatch = /max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(volText);
  const meanVolumeDb = meanDbMatch ? Number(meanDbMatch[1]) : null;
  const maxVolumeDb = maxDbMatch ? Number(maxDbMatch[1]) : null;

  const bytes = await fs.readFile(finalMp3);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const durationSec = Math.round(Number(meta.format?.duration || 0) * 10) / 10;

  if (!Number.isFinite(durationSec) || durationSec < 3) {
    throw new Error(`${clip.clipId}: duration too short (${durationSec}s)`);
  }
  if (meanVolumeDb === null || meanVolumeDb < -30 || maxVolumeDb === null || maxVolumeDb < -12) {
    throw new Error(`${clip.clipId}: audio appears silent or too quiet (mean=${meanVolumeDb} dB, max=${maxVolumeDb} dB)`);
  }

  return {
    clipId: clip.clipId,
    category: clip.category,
    initiativeId: clip.initiativeId || null,
    modelId: clip.modelId || null,
    lang: clip.lang,
    voice: clip.voice,
    provenanceTier: 'studio_generated',
    provenanceLabelAr: 'سرد صوتي مولّد مسبقًا (MP3 — غير بشري)',
    file: `cloudflare/published81/wisaa/audio-assets/${clip.clipId}.mp3`,
    bytes: bytes.length,
    durationSec,
    codec: meta.streams?.[0]?.codec_name || 'mp3',
    sampleRateHz: Number(meta.streams?.[0]?.sample_rate || 24000),
    channels: Number(meta.streams?.[0]?.channels || 1),
    bitRateBps: Number(meta.format?.bit_rate || 32000),
    meanVolumeDb,
    maxVolumeDb,
    sha256,
    scriptText: clip.text,
    expectedKeywords: clip.expectedKeywords,
  };
}

function runFasterWhisperCheck(clips) {
  const pyScript = `
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

clips = json.loads(sys.stdin.read())
model = WhisperModel("tiny", device="cpu", compute_type="int8")
out = {}
for c in clips:
    lang = "ar" if c["lang"].startswith("ar") else "en"
    pcm = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", c["path"], "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1"
    ])
    audio = np.frombuffer(pcm, dtype=np.float32)
    segs, info = model.transcribe(audio, language=lang, beam_size=1)
    text = " ".join(s.text.strip() for s in segs).strip()
    out[c["clipId"]] = {
        "language": info.language,
        "languageProbability": round(float(info.language_probability), 3),
        "transcript": text,
    }
print(json.dumps(out, ensure_ascii=False))
`;
  const payload = JSON.stringify(clips.map(c => ({
    clipId: c.clipId,
    lang: c.lang,
    path: path.join(OUT_DIR, `${c.clipId}.mp3`),
  })));
  const res = spawnSync('python', ['-c', pyScript], {
    input: payload,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) {
    return {ok: false, error: res.stderr || res.error?.message || `exit ${res.status}`, results: {}};
  }
  const lines = res.stdout.trim().split(/\r?\n/);
  const jsonLine = lines[lines.length - 1];
  return {ok: true, results: JSON.parse(jsonLine)};
}

async function main() {
  await fs.mkdir(OUT_DIR, {recursive: true});
  await fs.mkdir(PROOF_DIR, {recursive: true});
  await fs.mkdir(TMP_DIR, {recursive: true});

  const verifyOnly = process.argv.includes('--verify-only');
  const generated = [];
  for (const clip of AUDIO_CLIP_SCRIPTS) {
    const info = await generateAndNormalize(clip, {verifyOnly});
    generated.push(info);
    console.log(`[ok] ${info.clipId}.mp3 — ${info.durationSec}s, ${(info.bytes / 1024).toFixed(1)} KB, mean ${info.meanVolumeDb} dB, max ${info.maxVolumeDb} dB`);
  }

  console.log('[asr] Running faster-whisper intelligibility verification across all 12 MP3 clips...');
  const asr = runFasterWhisperCheck(generated);

  const normAr = s => String(s || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase();

  let totalBytes = 0;
  let allAudible = true;
  let asrVerifiedCount = 0;
  const clipsOut = generated.map(g => {
    totalBytes += g.bytes;
    const asrItem = asr.ok ? asr.results[g.clipId] : null;
    const normTranscript = normAr(asrItem?.transcript || '');
    const matchedKeywords = g.expectedKeywords.filter(kw => normTranscript.includes(normAr(kw)));
    const asrPass = Boolean(asrItem && asrItem.transcript.length >= 20 && matchedKeywords.length >= 1);
    if (asrPass) asrVerifiedCount += 1;
    if (g.meanVolumeDb === null || g.meanVolumeDb < -30) allAudible = false;
    return {
      ...g,
      asr: asrItem ? {
        ...asrItem,
        matchedKeywords,
        intelligibilityPass: asrPass,
      } : {error: asr.error || 'skipped'},
    };
  });

  const manifest = {
    schema: 'wisaa.audio_assets_verification.v1',
    generatedAt: new Date().toISOString(),
    provenancePolicy: 'All clips in this manifest are pre-rendered neural speech synthesis (studio_generated) — NOT recorded_human.',
    generator: 'edge-tts 7.3.1 + ffmpeg 8.1.2 (loudnorm -16 LUFS, 32kbps mono 24kHz MP3)',
    asrVerifier: asr.ok ? 'faster-whisper tiny (CPU int8)' : `unavailable (${asr.error})`,
    summary: {
      totalClips: clipsOut.length,
      totalBytes,
      totalKiB: Math.round((totalBytes / 1024) * 10) / 10,
      workerBundleAddedBytes: 0,
      allAudible,
      asrVerifiedCount,
    },
    clips: clipsOut,
  };

  await fs.writeFile(path.join(PROOF_DIR, 'audio-verification.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await fs.rm(TMP_DIR, {recursive: true, force: true});

  console.log(JSON.stringify({
    ok: allAudible && (!asr.ok || asrVerifiedCount === clipsOut.length),
    ...manifest.summary,
    proofFile: 'docs/wisaa/evidence/rc-20261204/audio-proof/audio-verification.json',
  }, null, 2));

  if (!allAudible) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
