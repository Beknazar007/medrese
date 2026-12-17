// Stand accounts created by e2e/fixtures/seed.py — made-up people only.
export const PASSWORD = "password";

export const USERS = {
  rector: { username: "rector", home: "/today" },
  dean: { username: "dean", home: "/today" },
  teacher: { username: "teacher", home: "/today", fullName: "Мамытов Азамат" },
  hafiz: { username: "hafiz", home: "/today", fullName: "Абдыкадыров Ислам" },
} as const;

export type Role = keyof typeof USERS;

// Extra accounts seeded only for the e2e run (E2E_EXTRA_DATA=1 in seed.py), not for videos.
export const EXTRA_USERS = {
  // Seeded always (not only for e2e); listed here so tests can log in as a second teacher.
  teacher2: { username: "teacher2", home: "/today", fullName: "Садыков Эрлан" },
  teacher3: { username: "teacher3", home: "/today", fullName: "Жээнбеков Канат" },
  teacher4: { username: "teacher4", home: "/today", fullName: "Токтоматов Нурлан" },
  teacher5: { username: "teacher5", home: "/today", fullName: "Эсенов Бакыт" },
  pwd_teacher_mobile: { username: "pwd_teacher_mobile", home: "/today" },
  pwd_teacher_desktop: { username: "pwd_teacher_desktop", home: "/today" },
  pwd_rector: { username: "pwd_rector", home: "/today" },
  // security, criteria 30–31: their passwords get changed during the test — one pair per device project.
  sess_teacher_mobile: { username: "sess_teacher_mobile", home: "/today" },
  sess_teacher_desktop: { username: "sess_teacher_desktop", home: "/today" },
  sess_hafiz_mobile: { username: "sess_hafiz_mobile", home: "/today" },
  sess_hafiz_desktop: { username: "sess_hafiz_desktop", home: "/today" },
  // security, criteria 22 and 26: a dean of his own department («Сессия бөлүмү») resets these teachers' passwords.
  sess_dean: { username: "sess_dean", home: "/today" },
  sess_dean_teacher_mobile: { username: "sess_dean_teacher_mobile", home: "/today" },
  sess_dean_teacher_desktop: { username: "sess_dean_teacher_desktop", home: "/today" },
  // maintenance, 10.8: a dean who heads no department.
  dean_nodep: { username: "dean_nodep", home: "/today" },
  // ux-fixes-2, criterion 43: exactly 60 characters.
  long_name_teacher: {
    username: "long_name_teacher",
    home: "/today",
    fullName: "Абдыкадыров-Сатыбалдиев Мухаммедали Абдыжапарович уулу Бекту",
  },
} as const;

export type ExtraUser = keyof typeof EXTRA_USERS;
