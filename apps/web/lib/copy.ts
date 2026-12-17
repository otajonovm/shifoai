export const dashboardCopy = {
  eyebrow: "Shifokor paneli",
  title: "Bugungi ishlar",
  lede: "Qabullar, bemorlar va suhbatlar bitta joyda.",
  action: "Qabullarga o'tish",
  sectionsLabel: "Bugungi bo'limlar",
  cards: [
    {
      id: "qabullar",
      title: "Qabullar",
      body: "Hozircha rejalashtirilgan qabul yo'q.",
    },
    {
      id: "bemorlar",
      title: "Bemorlar",
      body: "Hozircha bemor qo'shilmagan.",
    },
    {
      id: "suhbatlar",
      title: "Suhbatlar",
      body: "Telegram orqali kelgan suhbatlar shu yerda ko'rinadi.",
    },
  ],
} as const;

export const miniAppCopy = {
  eyebrow: "Telegram mini-ilova",
  title: "Shifokor ilovasi",
  lede: "Kabinetning Telegramdagi ko'rinishi. Hisobni ulash, bemorlar va qabullar shu yerda ochiladi.",
  sectionsLabel: "Keyingi qadamlar",
  cards: [
    {
      id: "ulash",
      title: "Hisobni ulash",
      body: "Veb-kabinetdan olingan bir martalik kod orqali Telegram hisobi ulanadi.",
    },
    {
      id: "bemorlar",
      title: "Bemorlar",
      body: "Ulangan hisobdagi bemorlar ro'yxati shu yerda turadi.",
    },
    {
      id: "qabullar",
      title: "Qabullar",
      body: "Kun tartibi mini-ilovada ochiladi.",
    },
  ],
} as const;

export const adminCopy = {
  eyebrow: "Super admin",
  title: "Platforma boshqaruvi",
  lede: "Klinikalar, AI chegarasi va yordam amallari.",
  notice:
    "Super admin bemorlarning shaxsiy ma'lumotlari, suhbatlari va qabul yozuvlarini ko'rmaydi.",
  sectionsLabel: "Boshqaruv bo'limlari",
  cards: [
    {
      id: "klinikalar",
      title: "Klinikalar",
      body: "Hozircha klinika yo'q. Bu ro'yxatda bemor ma'lumoti bo'lmaydi.",
    },
    {
      id: "ai",
      title: "AI chegarasi",
      body: "Har bir klinika uchun AI yoqish yoki o'chirish va kunlik limit shu yerda turadi.",
    },
    {
      id: "yordam",
      title: "Yordam jurnali",
      body: "Yordam amallari audit jurnaliga support sifatida yoziladi.",
    },
  ],
} as const;
