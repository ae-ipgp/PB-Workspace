# Changelog

## 4.10 - Celebrations, ending a semester, new look
- Ticking off a task, handing it in or finishing an exam plays a confetti burst, a tick that draws itself and a gentle glow.
- When every task and exam is finished, the app showers confetti, shows a banner on the dashboard and offers to end the semester; after archiving it offers to start the new semester.
- New look: layered surfaces, soft background glow, lift-on-hover cards, springy buttons, animated hero, floating tab bar on phones, count-up figures. All motion stops with reduced-motion.

## 4.9
**Added**
- A startup animation when the app is opened. Tap to skip; it does not replay on reload, and is still when the device asks for less motion.

## 4.8.1
**Changed**
- The campus is picked from the list of 27 IPG campuses; until then "IPG Kampus [Nama kampus]" is shown.
- Name, campus and intake share one row in Tetapan.
- The evening greeting is "Selamat petang".
- With no tasks at all, the dashboard says "Tiada tugasan."

## 4.8
**Added**
- Each person can set their IPG campus and intake year (Tetapan, "Kampus dan ambilan").

**Changed**
- A new user starts with an empty workspace.
- "Set semula contoh" is now "Kosongkan rekod".

## 4.7.2
**Changed**
- Elective courses show "(Elektif)" after their name on every page.

## 4.7.1
**Changed**
- The Google Drive panel is on the Tetapan page, no longer on Dokumen and Keputusan.

## 4.7
**Added**
- The result form fills in all six slip totals, and each can still be changed.
- Courses can be marked as Elektif.
- Files deleted in Google Drive are removed from the app, checked on opening, on returning and once a minute.

**Changed**
- "Guna kursus semasa" takes each course's credit from the last digit of its code.
- Semester cards on the Results page open and close; "Tambah slip" hides once a slip is attached.
- "Skala gred, pangkat dan kelas" is a button beside "Import keputusan".
- "Semester semasa" shows the running semester's name, for example "PISMP · Tahun 1 Semester I".

**Removed**
- The "Segerakkan fail" and "Cari dalam Drive" buttons: both now happen automatically.

## 4.6
**Changed**
- The Results page uses the slip's wording: Purata nilai gred (this examination and cumulative) and Jumlah kredit.
- Semester cards show Jumlah nilai gred when it has been recorded.
- Tarikh keputusan sits with the slip figures in the result form.

**Removed**
- The Keputusan and Sesi boxes in the result form. Text already saved is kept.

## 4.5.1
**Changed**
- The result form follows the slip: Jumlah nilai gred, Jumlah kredit and Purata nilai gred, each for this examination and cumulative.
- A new result starts with "Lulus, teruskan pengajian" as its outcome.

**Removed**
- Position in class and class size.

## 4.5
**Added**
- Google Classroom link for each course, opened from the course card.

**Changed**
- The search bar no longer shows "Ctrl K" (the shortcut still works).

## 4.4.1
**Added**
- Exam cards show how long the exam is, for example "1 jam 30 minit".

## 4.4
**Added**
- Exam topics (1–20) in the exam form, shown on the exam card as ranges or a list.

**Changed**
- The installed app and browser tab are named "PB Workspace".

## 4.3.1
**Changed**
- The refresh button is in the header on desktop and phones, instead of Tetapan and "Lagi".

## 4.3
**Added**
- Refresh button (Tetapan and "Lagi") that downloads the latest version and icons without touching records or files.

**Changed**
- Icon addresses carry a version number so browsers fetch the current artwork. Change it in `index.html` and `manifest.webmanifest` when the artwork changes.

## 4.2.1
**Fixed**
- Light mode: buttons on the dashboard banner stay readable when hovered.

**Changed**
- The language button is in the header on every screen size, no longer under "Lagi".
- The account button shows a sign-in or person icon with a sync status badge.
- Today fills its whole calendar card.
- Marks, credit, grade and grade point columns are centred.

## 4.2
**Added**
- PPISMP (3 semesters) and PISMP (12 semesters) programmes with the August–December, January–May and June–July terms.
- PNGK, class and year summary for each programme; "next semester" card that moves to PISMP after PPISMP.
- Import results from a file, merging without replacing existing records.

**Changed**
- Official IPG grade scale (A+ 4.00 to F 0.00, minimum pass C) and classes, from the IPGM handbook (August 2024).

**Removed**
- "Other exam" records.

## 4.1
**Added**
- Results page: final semester results with PNGS/PNGK, trend, grade distribution, year summary, ranking, other exams and result slips (picture or PDF).
- Sign in with Google.
- Google Drive stays connected when `GOOGLE_CLIENT_SECRET` is set in Vercel (`api/google.js`).
- New app icon and favicon.

**Changed**
- Supabase and Google public settings are built into `js/config.js`.
- Settings icon is now a gear. Exam end time label is "Tamat".

**Removed**
- Marks page, assessment weight and score fields, and target grades.

**Upgrading:** run `supabase.sql` again.

## 4.0
**Added**
- Exams: exam time (start and end), note links, notes.
- Marks page: weights, scores, target grade and the score still needed.
- Semester history: archive, view and restore.
- Offline mode, deadline reminders, calendar (.ics) export.
- Document list syncs through Supabase; files sync through Google Drive.
- Task checklists, links and deadline time; board view; quick search (Ctrl+K); focus timer; undo after delete.
- Automatic light/dark theme.

**Changed**
- New visual design on every page; larger text on phones.
- Code split into modules with Malay and English translation files and tests.
- Supabase and Google settings can be built into `js/config.js`.
- "Start new semester" now archives instead of deleting.
- Personal names removed from the sample data.

**Fixed**
- Reset and import now warn that they affect all signed-in devices, and download a backup first.
- A shared device no longer copies one account's records into another.
- Long file notes are no longer cut to 24 characters in Google Drive.
- Renaming a course code and deleting a file are now applied in Google Drive.
- Background sync no longer redraws the page while you type.
- A cloud refresh can no longer overwrite a change saved while it was loading.

**Upgrading from 3.x:** run `supabase.sql` again.

## 3.1
- PB-W. branding and refreshed responsive styling.
- Editable personal display name + lecturer names.
- Separate completed and submitted task flags, with legacy status migration.
- Centered date numerals in the academic calendar.
- Streamlined Documents actions and desktop sidebar.
- Online-oriented UI and legacy service worker retirement.
- Updated manifest, icons and bilingual strings.
