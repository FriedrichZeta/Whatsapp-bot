// Answers and word lists for rates, questions, zodiac and name meanings.

/** The cek* rates: emoji, what is measured, and comments for low → high scores. */
export const RATES = {
  cekganteng: { emoji: '😎', label: 'Ganteng', lines: ['Hmm... yang penting hatinya baik ya. 😅', 'Lumayan, kalau difoto dari jauh. 📸', 'Ganteng standar, aman dibawa kondangan. 👔', 'Wah, ganteng! Pantes banyak yang ngelirik. 😏', 'Gantengnya kebangetan, kaca aja minder! 🪞'] },
  cekcantik: { emoji: '💅', label: 'Cantik', lines: ['Cantiknya lagi loading, sabar ya. ⏳', 'Manis, apalagi kalau senyum. 😊', 'Cantik! Kamera HP aja betah. 📱', 'Cantiknya bikin salah fokus. 😍', 'Bidadari mana yang lagi turun ke grup ini? 👼'] },
  cekpintar: { emoji: '🧠', label: 'Pintar', lines: ['Otaknya lagi mode hemat daya. 🔋', 'Pintar kalau lagi mood aja. 📚', 'Lumayan cerdas, bisa diandalkan buat PR. ✏️', 'Pintar banget, jawaban kuis langsung kelar. 🏆', 'Jenius! Kalkulator aja nanya ke kamu. 🤓'] },
  cekhoki: { emoji: '🍀', label: 'Hoki', lines: ['Hari ini mending di rumah aja dulu. 🏠', 'Hoki tipis, jangan taruhan apa-apa ya. 🎲', 'Lumayan hoki, coba cari uang jatuh. 💰', 'Lagi hoki! Coba ikut giveaway. 🎁', 'Hoki parah! Semesta lagi berpihak ke kamu. 🌈'] },
  cekbucin: { emoji: '💘', label: 'Bucin', lines: ['Hati sekeras batu, susah luluh. 🪨', 'Bucin dikit, masih bisa diselamatkan. 🛟', 'Lumayan bucin, tiap lagu galau langsung relate. 🎧', 'Bucin akut, chat dibalas 1 detik. 📱', 'Level bucin dewa: rela antar jemput lintas kota! 🚗'] },
  cekwibu: { emoji: '🌸', label: 'Wibu', lines: ['Bersih, belum terkontaminasi. 🧼', 'Pernah nonton satu-dua anime, aman. 📺', 'Mulai suka bilang "nani?!" 😳', 'Wibu sejati, wallpaper HP-nya karakter anime. 🎌', 'Sudah tingkat sepuh, hafal opening anime dari tahun 2000-an! 🗾'] },
  cekkaya: { emoji: '💸', label: 'Kaya', lines: ['Dompet lagi puasa. 🫥', 'Cukup buat jajan cilok. 🍢', 'Lumayan, bisa traktir satu grup es teh. 🧋', 'Sultan kecil-kecilan! 👑', 'Sultan beneran, ATM-nya minta istirahat! 🏦'] },
};

export const RATE_GENERIC = ['Nggak banget. 🙈', 'Kurang, masih bisa ditingkatkan. 📉', 'Lumayan, setengah-setengah. 🤏', 'Bagus! 👍', 'Sempurna! 🔥'];

/** Funny "spirit companions" (khodam) for the meme. Harmless, silly. */
export const KHODAM = [
  'Macan Putih Pemalas', 'Kucing Oren Barbar', 'Rice Cooker Ajaib', 'Naga Kertas Origami', 'Bebek Karet Sakti',
  'Kipas Angin Tua', 'Sandal Jepit Kiri', 'Ayam Geprek Level 10', 'Burung Hantu Begadang', 'Kodok Penyanyi Dangdut',
  'Kancil Pencuri Timun', 'Harimau Sumatra Pemalu', 'Ikan Cupang Pemarah', 'Siput Pembalap', 'Cicak Dinding Pengintip',
  'Galon Kosong', 'Jin Botol Kecap', 'Kambing Hitam Jujur', 'Kucing Garong Kompleks', 'Remote TV Hilang',
  'Elang Jawa Gagah', 'Kura-kura Ninja Pensiun', 'Wajan Gosong', 'Tuyul Tobat', 'Kunang-kunang Penerang Jalan',
  'Bantal Guling Setia', 'Komodo Rebahan', 'Odong-odong Malam Minggu', 'Kerupuk Melempem', 'Pocong Penakut',
  'Charger Kabel Putus', 'Semut Pekerja Keras', 'Badak Bercula Satu Ramah', 'Gorengan Anget', 'Panda Kurang Tidur',
  'WiFi Tetangga', 'Banteng Ngantuk', 'Anak Ayam Kesasar', 'Es Teh Manis Jumbo', 'Lele Terbang',
];

export const TRAITS = [
  'baik hati', 'humoris', 'pemalu', 'setia kawan', 'pemalas (dikit)', 'rajin', 'pelupa', 'perhatian', 'keras kepala',
  'penyabar', 'gampang baper', 'jago ngelawak', 'suka ngemil', 'tukang tidur', 'perfeksionis', 'pemberani', 'kreatif',
  'cuek tapi peduli', 'royal', 'hemat', 'suka nyanyi', 'tukang ngaret', 'pendengar yang baik', 'ambisius', 'santuy',
  'kepo', 'romantis', 'jujur', 'dramatis', 'suka menolong', 'jago masak', 'overthinking', 'ceria', 'kalem', 'heboh',
];

export const ANSWERS_YESNO = [
  'Iya. ✅', 'Tentu saja! 💯', 'Pastinya. 👍', 'Kayaknya iya. 🤔', 'Bisa jadi. 🤷', 'Mungkin. 🌫️',
  'Coba tanya lagi nanti. ⏳', 'Rahasia. 🤫', 'Kayaknya nggak. 🙅', 'Nggak. ❌', 'Jelas nggak! 🚫', 'Nggak mungkin. 😂',
];
export const ANSWERS_WHEN = [
  'Besok. 📅', 'Lusa. 🗓️', 'Minggu depan. 📆', 'Bulan depan. 🌙', 'Tahun depan. 🎆', '5 menit lagi. ⏱️',
  'Sebentar lagi. ⏳', 'Nanti malam. 🌃', 'Pas lebaran monyet. 🐒', 'Tidak akan pernah. 🙈', 'Kalau kamu sudah rajin. 📚',
  '3 hari lagi. 3️⃣', '10 tahun lagi. 🧓', 'Waktu hujan turun. 🌧️', 'Hari Senin, jam 7 pagi. ⏰',
];
export const ANSWERS_CAN = [
  'Bisa banget! 💪', 'Bisa, asal usaha. 🔥', 'Mungkin bisa. 🤔', 'Bisa, tapi nanti. ⏳', 'Kayaknya susah. 😬',
  'Nggak bisa. ❌', 'Bisa kalau ditraktir dulu. 🍜', 'Coba aja dulu! 🍀', 'Mustahil. 🙅', 'Bisa, kalau kamu percaya. ✨',
];

/** Verdicts for ship/love, low → high. */
export const SHIP_LINES = [
  'Mending temenan aja. 🤝', 'Agak susah, tapi bukan nggak mungkin. 🌱', 'Ada harapan! Coba ngobrol lebih sering. 💬',
  'Cocok! Tinggal tunggu salah satu berani ngomong. 💌', 'Pasangan serasi! Kapan undangannya? 💍',
];
export const JODOH_LINES = [
  'Jodohmu masih nyasar di tempat lain. 🧭', 'Jodoh-jodohan doang, kayak sinetron yang batal tayang. 📺',
  'Kalau sering ketemu, bisa tumbuh benih-benih cinta. 🌱', 'Ini mah jodoh! Restu orang tua tinggal satu langkah lagi. 👨‍👩‍👧',
  'Jodoh dunia akhirat! Siap-siap pelaminan. 💒',
];

/** Zodiac signs: Indonesian/English names, emoji and their date range [month, day]. */
export const ZODIAC = [
  { key: 'capricorn', id: 'capricorn', en: 'Capricorn', emoji: '♑', from: [12, 22], to: [1, 19] },
  { key: 'aquarius', id: 'aquarius', en: 'Aquarius', emoji: '♒', from: [1, 20], to: [2, 18] },
  { key: 'pisces', id: 'pisces', en: 'Pisces', emoji: '♓', from: [2, 19], to: [3, 20] },
  { key: 'aries', id: 'aries', en: 'Aries', emoji: '♈', from: [3, 21], to: [4, 19] },
  { key: 'taurus', id: 'taurus', en: 'Taurus', emoji: '♉', from: [4, 20], to: [5, 20] },
  { key: 'gemini', id: 'gemini', en: 'Gemini', emoji: '♊', from: [5, 21], to: [6, 20] },
  { key: 'cancer', id: 'kanker', en: 'Cancer', emoji: '♋', from: [6, 21], to: [7, 22] },
  { key: 'leo', id: 'leo', en: 'Leo', emoji: '♌', from: [7, 23], to: [8, 22] },
  { key: 'virgo', id: 'virgo', en: 'Virgo', emoji: '♍', from: [8, 23], to: [9, 22] },
  { key: 'libra', id: 'libra', en: 'Libra', emoji: '♎', from: [9, 23], to: [10, 22] },
  { key: 'scorpio', id: 'scorpio', en: 'Scorpio', emoji: '♏', from: [10, 23], to: [11, 21] },
  { key: 'sagittarius', id: 'sagitarius', en: 'Sagittarius', emoji: '♐', from: [11, 22], to: [12, 21] },
];

export const HOROSCOPE = {
  love: [
    'Ada yang diam-diam memperhatikanmu hari ini. 👀', 'Hubunganmu butuh obrolan santai, bukan drama. ☕',
    'Kirim pesan duluan nggak bikin kamu kalah, kok. 💬', 'Hari yang pas buat memperbaiki salah paham. 🤝',
    'Jomblo? Santai, fokus ke diri sendiri dulu. 🌱', 'Perhatian kecil darimu akan berarti besar buat seseorang. 💝',
    'Jangan terlalu banyak berharap, nikmati prosesnya. 🌊', 'Senyummu hari ini bisa bikin orang jatuh hati. 😊',
  ],
  work: [
    'Tugas yang ditunda kemarin minta diselesaikan hari ini. 📋', 'Idemu bakal didengar, jangan ragu bicara. 💡',
    'Kerja tim lebih lancar kalau kamu sabar sedikit. 🤝', 'Fokus satu hal dulu, jangan semua sekaligus. 🎯',
    'Ada kesempatan belajar hal baru, ambil! 📚', 'Istirahat sebentar justru bikin kerjamu lebih cepat. ⏸️',
    'Hari yang bagus untuk merapikan jadwal. 🗓️', 'Kerja kerasmu mulai kelihatan hasilnya. 📈',
  ],
  money: [
    'Tahan dulu keinginan checkout keranjang belanja. 🛒', 'Ada rezeki kecil yang tak terduga. 💰',
    'Bagus buat mulai menabung, walau sedikit. 🐷', 'Hati-hati dengan pengeluaran kecil yang sering. ☕',
    'Jangan pinjamkan uang tanpa catatan. 📝', 'Traktir diri sendiri boleh, asal tidak berlebihan. 🍰',
  ],
  health: [
    'Minum air putih lebih banyak hari ini. 💧', 'Tidur lebih awal, badanmu butuh istirahat. 😴',
    'Jalan kaki sebentar bikin pikiran lebih segar. 🚶', 'Kurangi begadang dan scroll malam-malam. 📵',
    'Sarapan dulu sebelum beraktivitas. 🍳', 'Tarik napas dalam-dalam kalau mulai stres. 🧘',
  ],
};
export const LUCKY_COLORS = ['merah', 'biru', 'hijau', 'kuning', 'ungu', 'oranye', 'putih', 'hitam', 'pink', 'cokelat', 'abu-abu', 'emas'];

/** Name meanings: a playful made-up reading. */
export const NAME_MEANINGS = [
  'pembawa tawa di setiap tongkrongan', 'penjaga rahasia teman-temannya', 'orang yang selalu ingat ulang tahun teman',
  'pemburu diskon tanggal kembar', 'pemimpin yang tenang saat semua panik', 'penggemar berat makanan pedas',
  'pemikir yang suka melamun di jendela', 'sahabat yang selalu datang paling cepat saat dibutuhkan',
  'penakluk tugas di menit terakhir', 'pecinta tidur siang', 'pencerah suasana grup yang sepi', 'penyimpan seribu ide',
  'pejuang yang tidak gampang menyerah', 'penasihat bijak dadakan', 'pemilik senyum yang menular',
  'penjelajah tempat makan baru', 'pengumpul stiker WhatsApp terbanyak', 'pendengar curhat terbaik',
];
export const NAME_STRENGTHS = ['setia', 'kreatif', 'pemaaf', 'cerdas', 'lucu', 'pekerja keras', 'jujur', 'peduli', 'berani', 'sabar', 'rapi', 'optimis'];
export const NAME_WEAKNESSES = ['suka telat bales chat', 'gampang lapar', 'pelupa naruh barang', 'susah bangun pagi', 'suka overthinking', 'gampang baper', 'suka menunda', 'terlalu baik hati'];
