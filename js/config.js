// Public settings for this website. Fill these in once and every user only has to sign in.
//
// SAFE to put here (they are designed to be public):
//   - Supabase Project URL
//   - Supabase publishable key (sb_publishable_...) or legacy "anon" key
//   - Google OAuth *Web Client ID* (ends with .apps.googleusercontent.com)
//
// NEVER put here: a Supabase secret / service_role key, or a Google client secret.
//
// Leave a value empty to let each device type it in under Settings instead.
export const CONFIG = {
  supabaseUrl: 'https://tychsfqumervmzturnhi.supabase.co',
  supabaseKey: 'sb_publishable_jJ9hQLSde2THjBKPtRi9oA_tJz3VSUx',
  googleClientId: '906120710545-is9sf2clclccub809p2vb8ucilev3ge3.apps.googleusercontent.com'
};

// Grading rules from IPGM's "Buku Panduan dan Syarat Penganugerahan Sijil/Diploma/Ijazah IPG"
// (updated August 2024). `min` is the lowest mark for the grade. C (2.00) is the lowest pass.
export const GRADE_SCALE = [
  { grade: 'A+', min: 90, points: 4.00, remark: 'outstanding' },
  { grade: 'A', min: 80, points: 3.84, remark: 'excellent' },
  { grade: 'A-', min: 75, points: 3.67, remark: 'excellent' },
  { grade: 'B+', min: 70, points: 3.33, remark: 'credit' },
  { grade: 'B', min: 65, points: 3.00, remark: 'credit' },
  { grade: 'B-', min: 60, points: 2.67, remark: 'credit' },
  { grade: 'C+', min: 55, points: 2.33, remark: 'pass' },
  { grade: 'C', min: 50, points: 2.00, remark: 'pass' },
  { grade: 'C-', min: 40, points: 1.67, remark: 'fail' },
  { grade: 'D+', min: 30, points: 1.33, remark: 'fail' },
  { grade: 'D', min: 20, points: 1.00, remark: 'fail' },
  { grade: 'E', min: 10, points: 0.67, remark: 'fail' },
  { grade: 'F', min: 0, points: 0.00, remark: 'fail' }
];
export const PASS_POINTS = 2.00;

// The 27 IPG campuses, north to south, then the east coast, Sabah and Sarawak.
export const CAMPUSES = [
  "Perlis", "Darulaman", "Sultan Abdul Halim", "Pulau Pinang", "Tuanku Bainun", "Ipoh", "Bahasa Melayu", "Bahasa Antarabangsa", "Ilmu Khas", "Pendidikan Islam", "Pendidikan Teknik", "Raja Melewar", "Perempuan Melayu Melaka", "Tun Hussein Onn", "Temenggong Ibrahim", "Kota Bharu", "Sultan Mizan", "Dato' Razali Ismail", "Tengku Ampuan Afzan", "Gaya", "Kent", "Keningau", "Tawau", "Batu Lintang", "Tun Abdul Razak", "Rajang", "Sarawak"
].map(name => `IPG Kampus ${name}`);

// The two programmes, in the order they are taken. `intake` is the year of the August intake.
// Each academic year has Semester I (Aug-Dec), II (Jan-May) and III (Jun-Jul, short).
// `classes` are the standings by PNGK, best first.
export const PROGRAMMES = {
  PPISMP: {
    semesters: 3, intake: 2025,
    classes: [
      { key: 'cemerlang', min: 3.75 }, { key: 'kepujian', min: 3.25 },
      { key: 'lulus', min: 2.00 }, { key: 'gagal', min: 0 }
    ]
  },
  PISMP: {
    semesters: 12, intake: 2026,
    classes: [
      { key: 'first', min: 3.75 }, { key: 'secondUpper', min: 3.00 },
      { key: 'secondLower', min: 2.00 }, { key: 'gagal', min: 0 }
    ]
  }
};
