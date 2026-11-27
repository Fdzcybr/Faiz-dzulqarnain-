import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSpeechLanguage,
  evaluateVerbatimMatch,
  getBrowserProsodyParams,
  prepareTextForNaturalSpeech,
  rankBrowserVoices,
  splitIntoNaturalClauses,
  wrapPcm16ToWav,
} from './speechProsody';

test('evaluateVerbatimMatch accepts exact recitation and flags conversational filler or improvisation', () => {
  const expected =
    'Hutan tropis Nusantara menyimpan keanekaragaman hayati yang luar biasa. Mengapa kelestarian hutan penting bagi iklim global?';
  const good = evaluateVerbatimMatch(
    expected,
    'Hutan tropis Nusantara menyimpan keanekaragaman hayati yang luar biasa. Mengapa kelestarian hutan penting bagi iklim global?'
  );
  assert.equal(good.isVerbatim, true);
  assert.equal(good.hasConversationalPrefix, false);
  assert.ok(good.wordRecall >= 0.95);

  const filler = evaluateVerbatimMatch(
    expected,
    'Baik, saya akan membacakan: Hutan tropis Nusantara menyimpan keanekaragaman hayati yang luar biasa.'
  );
  assert.equal(filler.isVerbatim, false);
  assert.equal(filler.hasConversationalPrefix, true);

  const answeredQuestion = evaluateVerbatimMatch(
    expected,
    'Hutan tropis Nusantara sangat kaya. Kelestarian hutan penting karena pohon menyerap karbon dioksida, menghasilkan oksigen, menjaga suhu bumi, dan mencegah perubahan iklim secara global.'
  );
  assert.equal(answeredQuestion.isVerbatim, false);
});

test('wrapPcm16ToWav writes valid 44-byte RIFF WAVE PCM header', () => {
  const pcm = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
  const wav = wrapPcm16ToWav(pcm, 24000, 1, 16);
  assert.equal(wav.byteLength, 48);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...wav.slice(36, 40)), 'data');
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(24, true), 24000);
  assert.equal(view.getUint32(40, true), 4);
});

test('detectSpeechLanguage distinguishes Indonesian and English passages', () => {
  assert.equal(
    detectSpeechLanguage('Pagi itu kabut turun lebih rendah dari biasanya di lembah timur.'),
    'id-ID'
  );
  assert.equal(
    detectSpeechLanguage(
      'Morning light spilled quietly across the wooden desk as she turned to the opening chapter.'
    ),
    'en-US'
  );
});

test('prepareTextForNaturalSpeech strips footnotes, expands Indonesian abbreviations, and softens dashes', () => {
  const raw = 'Bab 1: Pengantar — Lihat catatan [12] pada hlm. 45 dkk. dan No. 3...';
  const cleaned = prepareTextForNaturalSpeech(raw);
  assert.ok(!cleaned.includes('[12]'));
  assert.ok(cleaned.includes('Bab 1, Pengantar'));
  assert.ok(cleaned.includes('halaman 45'));
  assert.ok(cleaned.includes('dan kawan-kawan'));
  assert.ok(cleaned.includes('Nomor 3'));
  assert.ok(!cleaned.includes('—'));
});

test('splitIntoNaturalClauses creates breathing pauses and preserves dialogue/questions', () => {
  const text =
    '"Apakah hujan sudah reda?" tanya Pak Danu pelan. Ia menatap jendela kaca yang berembun, lalu menarik napas panjang sebelum kembali bercerita kepada para tamu.';
  const clauses = splitIntoNaturalClauses(text, false);
  assert.ok(clauses.length >= 2);
  assert.equal(clauses[0].isQuestion, true);
  assert.ok(clauses[0].pauseAfterMs >= 350);
  const headingClauses = splitIntoNaturalClauses('Bab 2: Pelabuhan Tua', true);
  assert.equal(headingClauses.length, 1);
  assert.equal(headingClauses[0].isHeading, true);
  assert.ok(headingClauses[0].pauseAfterMs >= 600);
});

test('getBrowserProsodyParams preserves natural pitch 1.0 while adjusting pause cadence per preset', () => {
  const clause = splitIntoNaturalClauses('Apakah semua baik-baik saja?', false)[0];
  const warm = getBrowserProsodyParams('audiobook_warm', 1.0, clause);
  const calm = getBrowserProsodyParams('bedtime_calm', 1.0, clause);
  assert.equal(warm.pitch, 1.0);
  assert.equal(calm.pitch, 1.0);
  assert.ok(calm.rate < warm.rate);
  assert.ok(calm.pauseMs > warm.pauseMs);
});

test('rankBrowserVoices prioritizes natural Indonesian voices over robotic or English ones', () => {
  const voices = [
    { voiceURI: 'espeak-id', name: 'eSpeak Indonesian', lang: 'id-ID', localService: true },
    { voiceURI: 'en-natural', name: 'Microsoft Aria Online (Natural)', lang: 'en-US', localService: false },
    { voiceURI: 'id-natural', name: 'Microsoft Gadis Online (Natural)', lang: 'id-ID', localService: false },
    { voiceURI: 'id-google', name: 'Google Bahasa Indonesia', lang: 'id-ID', localService: false },
  ];
  const ranked = rankBrowserVoices(voices, 'id-ID');
  assert.ok(['id-natural', 'id-google'].includes(ranked[0].voiceURI));
  assert.ok(['id-natural', 'id-google'].includes(ranked[1].voiceURI));
  assert.equal(ranked[ranked.length - 1].voiceURI, 'espeak-id');
});
