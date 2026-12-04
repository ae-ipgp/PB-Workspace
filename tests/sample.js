// Made-up records for the tests. The app itself starts empty.
import { normalizeData, COURSE_COLORS } from '../js/core/model.js';

const course = (id, name, index) => ({ id, name, color: COURSE_COLORS[index][0], soft: COURSE_COLORS[index][1] });
const task = (id, courseId, number, title, type, due, status, notes = '') =>
  ({ id, course: courseId, number, title, type, due, status, group: '', notes });
const exam = (id, courseId) => ({ id, course: courseId, date: '', venue: '', notes: '', status: 'pending' });

/** Starting sample for a brand-new device. It deliberately contains no personal names. */
export function sampleData() {
  return normalizeData({
    profile: { displayName: '' },
    courses: [
      course('MPU6122', 'English Language Proficiency', 0),
      course('PKUK6013', 'Pengurusan Tingkah Laku Murid Berkeperluan Pendidikan Khas', 1),
      course('PKUK6023', 'Psikologi dan Perkembangan Kanak-kanak Berkeperluan Khas', 2),
      course('PKUK6032', 'Rancangan Pendidikan Individu', 3),
      course('EDUP6013', 'Sejarah Pendidikan di Malaysia', 4),
      course('EDUP6023', 'Teknologi untuk Pengajaran dan Pembelajaran', 5)
    ],
    tasks: [
      task('t01', 'MPU6122', 'T1', 'Grammar Test', 'Ujian', '2026-09-14', 'completed'),
      task('t02', 'MPU6122', 'T2', 'Performance (Role Play)', 'Persembahan', '2026-10-22', 'pending'),
      task('t03', 'MPU6122', 'T3', 'Written Assignment (Review)', 'Penulisan', '2026-11-05', 'pending', 'Teks belum diberikan.'),
      task('t04', 'PKUK6013', 'T1', 'Penulisan Esei', 'Penulisan', '2026-10-28', 'submitted'),
      task('t05', 'PKUK6013', 'T2', 'Penghasilan Produk (Kit Digital)', 'Penghasilan produk', '2026-10-25', 'pending', 'Lawatan ke PPKI.'),
      task('t06', 'PKUK6023', 'T1', 'Penulisan', 'Penulisan', '2026-09-27', 'submitted'),
      task('t07', 'PKUK6023', 'T2', 'Penghasilan Produk (BBM)', 'Penghasilan produk', '2026-11-01', 'pending', 'Lawatan ke PPKI.'),
      task('t08', 'PKUK6032', 'T1', 'Ujian', 'Ujian', '2026-09-14', 'completed'),
      task('t09', 'PKUK6032', 'T2', 'Penghasilan Produk (RPI)', 'Penghasilan produk', '2026-10-19', 'pending', 'Lawatan ke PPKI.'),
      task('t10', 'PKUK6032', 'T3', 'Pelaporan Temu Bual', 'Penulisan', '2026-11-19', 'pending'),
      task('t11', 'EDUP6013', 'T1', 'Ujian', 'Ujian', '2026-09-08', 'completed'),
      task('t12', 'EDUP6013', 'T2', 'Penulisan Akademik', 'Penulisan', '2026-10-07', 'submitted'),
      task('t13', 'EDUP6023', 'T1', 'Ujian', 'Ujian', '2026-09-02', 'completed'),
      task('t14', 'EDUP6023', 'T2', 'Persembahan', 'Persembahan', '2026-10-01', 'submitted'),
      task('t15', 'EDUP6023', 'T3', 'Penghasilan Produk (Google Sites)', 'Penghasilan produk', '2026-10-20', 'pending')
    ],
    exams: [exam('e01', 'PKUK6013'), exam('e02', 'PKUK6023'), exam('e03', 'EDUP6013')]
  });
}
