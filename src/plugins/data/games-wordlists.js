// Words for hangman (with a category as the clue) and for the bot's turns in word chain.

const group = (obj) => Object.entries(obj).flatMap(([cat, words]) => words.split(' ').map((word) => ({ word, cat })));

export const HANGMAN_EN = group({
  Animal: 'elephant giraffe penguin dolphin kangaroo octopus butterfly squirrel crocodile tortoise hamster leopard',
  Food: 'pancake sandwich noodles chocolate avocado pineapple broccoli spaghetti cupcake popcorn',
  Place: 'library hospital airport museum stadium castle village island desert jungle',
  Thing: 'umbrella keyboard backpack telescope blanket lantern scissors compass necklace calendar',
  Job: 'teacher pilot farmer dentist painter plumber engineer firefighter',
  Nature: 'volcano rainbow thunder glacier waterfall mountain hurricane',
});

export const HANGMAN_ID = group({
  Hewan: 'kelinci jerapah harimau kumbang beruang merpati kambing kerbau komodo cendrawasih',
  Makanan: 'rendang martabak gorengan rambutan semangka durian kerupuk lontong ketoprak',
  Tempat: 'sekolah perpustakaan bioskop pelabuhan stasiun bandara masjid pasar kampung',
  Benda: 'payung lemari jendela kacamata gunting sepatu televisi kalender penggaris',
  Pekerjaan: 'dokter nelayan petani polisi wartawan arsitek',
  Alam: 'pelangi gunung sungai matahari samudra hujan petir',
});

const words = (s) => s.split(/\s+/).filter(Boolean);

export const CHAIN_EN = words(`
  apple anchor arrow artist autumn bread butter button bridge basket candle castle cherry circle copper
  dragon desert dinner doctor dolphin eagle engine energy empire evening falcon forest garden ginger guitar
  galaxy hammer harbor helmet honey island insect igloo iron jacket jungle jelly journey kettle kitten koala
  kingdom ladder lemon lizard lantern meadow mirror monkey marble napkin needle number noodle orange ocean
  oyster object pencil pepper planet pirate puzzle quarter queen quiet rabbit rocket river ribbon salad
  silver spider summer table tiger tunnel turtle umbrella uncle unicorn velvet violin valley wagon window
  winter walnut xylophone yellow yogurt yacht zebra zipper zombie needle eleven lemonade ear earth ruler
  rain tower yard dream nest tent ten tree elbow wolf frog goat tea apron ant end danger rose ever
`);

export const CHAIN_ID = words(`
  ayam anggur awan api angin abu bola buku bunga bulan batu baju cabai cermin cicak cuaca dompet daun
  danau durian ekor elang emas es gajah garam gunung gitar hujan hutan harimau hati ikan itik intan ibu
  jagung jalan jeruk jarum kambing kunci kucing kopi lampu laut lemari lilin madu meja mangga mobil nasi
  nanas naga nyamuk obor obat oli ombak padi pasir pintu pisang roti rumah rusa rambut sapi sabun sepatu
  sungai tahu tali tikus topi udang ular ubi uang vas wajan warna wortel yoyo zebra kerupuk kasur tomat
  telur hiu rambutan hantu kuda tas kaki karet ketupat terang raja nenek kakek kecap tempe tebu tikar
  emak ember enak kertas kartu kapal lontong gelas genteng garpu gorengan nangka nelayan roda sate sendok
`);
