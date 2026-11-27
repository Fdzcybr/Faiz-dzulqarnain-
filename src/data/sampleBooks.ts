import type { BookDocument } from '../types/book';
import { buildBookStructure } from '../utils/textChunker';

export const HERO_DESK_IMAGE = '/src/assets/images/hero_reading_desk_1795787281098.jpg';

function createSampleBook(params: {
  id: string;
  title: string;
  author: string;
  format: BookDocument['format'];
  fileName: string;
  coverImage: string;
  coverAccent: string;
  recommendedVoice: BookDocument['recommendedVoice'];
  recommendedPreset: BookDocument['recommendedPreset'];
  aiSummary: string;
  aiIntonationNote: string;
  chapters: Array<{ title: string; text: string }>;
}): BookDocument {
  const built = buildBookStructure('', params.title, params.chapters);
  return {
    id: params.id,
    title: params.title,
    author: params.author,
    format: params.format,
    fileName: params.fileName,
    addedAt: '2026-11-20T08:00:00.000Z',
    coverImage: params.coverImage,
    coverAccent: params.coverAccent,
    wordCount: built.wordCount,
    estimatedMinutes: built.estimatedMinutes,
    chapters: built.chapters,
    segments: built.segments,
    lastSegmentIndex: 0,
    bookmarks: [],
    isSample: true,
    recommendedVoice: params.recommendedVoice,
    recommendedPreset: params.recommendedPreset,
    aiSummary: params.aiSummary,
    aiIntonationNote: params.aiIntonationNote,
  };
}

export const SAMPLE_BOOKS: BookDocument[] = [
  createSampleBook({
    id: 'sample-senja-nusantara',
    title: 'Senja di Punggung Nusantara',
    author: 'Nadia Prameswari',
    format: 'PDF',
    fileName: 'Senja_di_Punggung_Nusantara.pdf',
    coverImage: '/src/assets/images/cover_senja_nusantara_1795787281192.jpg',
    coverAccent: '#145345',
    recommendedVoice: 'Kore',
    recommendedPreset: 'storyteller_expressive',
    aiSummary:
      'Catatan perjalanan sastra menyusuri desa-desa lereng gunung dan pelabuhan tua di timur Indonesia. Menggambarkan perjumpaan manusia dengan alam lewat prosa yang puitis dan tenang.',
    aiIntonationNote:
      'Gunakan ritme bercerita hangat dengan jeda halus di setiap pergantian lanskap dan dialog.',
    chapters: [
      {
        title: 'Bab 1: Kabut Pertama di Lembah Timur',
        text: `Pagi itu kabut turun lebih rendah dari biasanya, menyelubungi barisan pinus dan atap seng yang masih basah oleh embun malam. Dari beranda kayu rumah singgah, aroma kopi sangrai perlahan mengalir menemani suara ayam hutan di kejauhan.

"Kalau matahari sudah melewati punggung bukit, jalan setapak ke teluk akan mulai kering," ujar Pak Danu sambil menata dua cangkir keramik di atas meja. Nada suaranya tenang, seolah waktu di lembah ini tidak pernah terburu-buru.

Aku membuka buku catatan yang ujung kertasnya mulai melengkung karena udara pegunungan. Di halaman pertama, tertulis sebuah pengingat sederhana: dengarkan tempat yang kau datangi sebelum mencoba menceritakannya kembali.`,
      },
      {
        title: 'Bab 2: Pelabuhan Tua dan Lampu Mercusuar',
        text: `Menjelang sore, perjalanan menuruni lereng membawa kami ke sebuah teluk berair tenang. Perahu-perahu kayu bercat biru pudar bersandar rapi, bergoyang pelan mengikuti napas pasang yang datang dari laut lepas.

Di ujung dermaga batu, seorang penjahit layar tua masih menekuni kain kanvas tebal dengan jarum kuningan. Setiap tarikan benangnya terukur, berirama, seperti kalimat-kalimat dalam sebuah kisah panjang yang telah ia hafal di luar kepala.

Ketika cahaya jingga mulai meredup di garis cakrawala, lampu mercusuar menyala untuk pertama kalinya malam itu. Sinarnya menyapu permukaan air, menandai batas tipis antara daratan yang kita kenal dan samudra yang selalu menyimpan cerita baru.`,
      },
    ],
  }),
  createSampleBook({
    id: 'sample-arsitektur-pikiran',
    title: 'Arsitektur Pikiran yang Tenang',
    author: 'Dr. Hendra Kusuma',
    format: 'EPUB',
    fileName: 'Arsitektur_Pikiran_yang_Tenang.epub',
    coverImage: '/src/assets/images/cover_arsitektur_pikiran_1795787282091.jpg',
    coverAccent: '#3F4B46',
    recommendedVoice: 'Charon',
    recommendedPreset: 'academic_clear',
    aiSummary:
      'Esai reflektif tentang bagaimana ruang, cahaya, dan kebiasaan membaca membentuk kejernihan berpikir di tengah kebisingan informasi modern.',
    aiIntonationNote:
      'Bacakan dengan artikulasi jernih, tempo terukur, dan penekanan tegas pada gagasan utama.',
    chapters: [
      {
        title: 'Bab 1: Ruang Hening dan Daya Ingat',
        text: `Setiap bangunan yang dirancang dengan baik selalu menyediakan ruang jeda—sebuah selasar terbuka, lengkungan batu yang membingkai cahaya, atau halaman dalam yang meredam riuh jalanan. Pikiran manusia bekerja dengan prinsip arsitektur yang serupa.

Ketika perhatian kita terus-menerus terpecah oleh pemberitahuan singkat, ingatan jangka panjang kehilangan tempat untuk mengendap. Membaca dan mendengarkan sebuah bab secara utuh melatih kembali kemampuan kita menyusun gagasan secara runtut.

Para peneliti kognitif menemukan bahwa mendengarkan narasi dengan intonasi alami membantu otak menangkap struktur argumen sekaligus nuansa emosional penulisnya. Suara manusia menghadirkan irama yang tidak selalu terlihat pada baris teks datar.`,
      },
      {
        title: 'Bab 2: Kebiasaan Kecil di Meja Kerja',
        text: `Membangun kejernihan tidak menuntut perubahan besar dalam semalam. Mulailah dengan menyisihkan dua puluh menit setiap pagi atau sore khusus untuk satu bacaan utuh tanpa membuka jendela lain.

Biarkan telinga dan mata bekerja bergantian. Saat lelah menatap layar, dengarkan bab lanjutan sambil berjalan santai atau menyeduh teh. Dengan cara ini, buku kembali menjadi teman percakapan yang hadir sepanjang hari.`,
      },
    ],
  }),
  createSampleBook({
    id: 'sample-catatan-samudra',
    title: 'Catatan Pelayaran di Bawah Bulan Sabit',
    author: 'Raka Suryadarma',
    format: 'DOCX',
    fileName: 'Catatan_Pelayaran_Bulan_Sabit.docx',
    coverImage: '/src/assets/images/cover_catatan_samudra_1795787282973.jpg',
    coverAccent: '#1F3A4B',
    recommendedVoice: 'Zephyr',
    recommendedPreset: 'bedtime_calm',
    aiSummary:
      'Kumpulan catatan harian seorang navigator kapal layar tradisional yang memetakan bintang, angin musim, dan ketenangan laut malam.',
    aiIntonationNote:
      'Tempo perlahan, lembut, dan mengalir seperti deburan ombak malam.',
    chapters: [
      {
        title: 'Bagian 1: Angin Timur dan Bintang Penunjuk',
        text: `Di tengah laut pada pukul dua dini hari, tidak ada batas yang tegas antara langit dan permukaan air selain pantulan tipis bulan sabit. Layar utama mengembang penuh, menangkap angin timur yang sejuk dan stabil.

Nahkoda berdiri tenang di dekat kemudi kayu, matanya sesekali menatap gugusan bintang di utara. Baginya, laut bukanlah ruang kosong, melainkan peta hidup yang selalu berbicara melalui arah ombak, suhu udara, dan aroma garam.

Malam seperti ini mengajarkan kesabaran. Kapal tidak perlu memaksa angin berubah arah; cukup menata layar dengan tepat, lalu membiarkan perjalanan membawa kita tiba pada waktunya.`,
      },
    ],
  }),
];
