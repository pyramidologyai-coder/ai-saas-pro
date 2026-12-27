/**
 * Page chrome in four languages. The AI itself replies in whatever language the
 * visitor writes in — this is only the furniture around it: buttons, headings,
 * the open/closed line.
 *
 * Adding a language is one entry here. Set `rtl: true` and the whole page
 * mirrors.
 */

export type LangCode = "en" | "ms" | "ar" | "zh";

// `short` is for the phone header, where a full "Bahasa Melayu" would leave the
// business no room for its own name.
export const LANGUAGES: { code: LangCode; label: string; short: string; rtl?: boolean }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "ms", label: "Bahasa Melayu", short: "BM" },
  { code: "ar", label: "العربية", short: "ع", rtl: true },
  { code: "zh", label: "中文", short: "中文" },
];

export type Copy = {
  askUs: string;
  chatWith: string;          // "Chat with {name}"
  openNow: string;
  closesAt: string;          // "Closes {time}"
  closedNow: string;
  opensAt: string;           // "Opens {day} {time}"
  closedToday: string;
  services: string;
  hours: string;
  findUs: string;
  callUs: string;
  from: string;
  minutes: string;           // "{n} min"
  askAboutIt: string;
  typeMessage: string;
  send: string;
  poweredNote: string;
  today: string;
  days: string[];            // Mon-first
  bookNow: string;
  close: string;
  speak: string;             // the microphone button
  listening: string;
  soundOn: string;           // "Read replies aloud"
  soundOff: string;
  micBlocked: string;        // when the browser refuses the microphone
  booked: string;            // the card a saved booking is shown on
  cancelled: string;
  withWho: string;           // "with {name}"
  fromTeam: string;          // above a reply a person wrote in the inbox
  inPerson: string;          // under the name while that person has the conversation
  addToCalendar: string;
  changeBooking: string;
  directions: string;
};

export const COPY: Record<LangCode, Copy> = {
  en: {
    askUs: "Ask us anything",
    chatWith: "Chat with {name}",
    openNow: "Open now",
    closesAt: "closes {time}",
    closedNow: "Closed",
    opensAt: "opens {day} {time}",
    closedToday: "Closed today",
    services: "Services and prices",
    hours: "Opening hours",
    findUs: "Find us",
    callUs: "Call",
    from: "from",
    minutes: "{n} min",
    askAboutIt: "Ask about this",
    typeMessage: "Type a message",
    send: "Send",
    poweredNote: "Replies are instant, day or night.",
    today: "Today",
    days: ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],
    bookNow: "Book an appointment",
    close: "Close",
    speak: "Speak",
    listening: "Listening…",
    soundOn: "Read replies aloud",
    soundOff: "Sound off",
    micBlocked: "Microphone not allowed. Type instead.",
    booked: "Booked",
    cancelled: "Cancelled",
    withWho: "with {name}",
    fromTeam: "From the {business} team",
    inPerson: "Someone from {business} is replying",
    addToCalendar: "Add to calendar",
    changeBooking: "Change or cancel",
    directions: "Directions",
  },
  ms: {
    askUs: "Tanya kami apa sahaja",
    chatWith: "Berbual dengan {name}",
    openNow: "Buka sekarang",
    closesAt: "tutup {time}",
    closedNow: "Tutup",
    opensAt: "buka {day} {time}",
    closedToday: "Tutup hari ini",
    services: "Perkhidmatan dan harga",
    hours: "Waktu operasi",
    findUs: "Lokasi kami",
    callUs: "Telefon",
    from: "dari",
    minutes: "{n} minit",
    askAboutIt: "Tanya tentang ini",
    typeMessage: "Taip mesej",
    send: "Hantar",
    poweredNote: "Jawapan segera, siang atau malam.",
    today: "Hari ini",
    days: ["Isnin","Selasa","Rabu","Khamis","Jumaat","Sabtu","Ahad"],
    bookNow: "Buat temujanji",
    close: "Tutup",
    speak: "Cakap",
    listening: "Sedang mendengar…",
    soundOn: "Bacakan jawapan",
    soundOff: "Bunyi dimatikan",
    micBlocked: "Mikrofon tidak dibenarkan. Sila taip.",
    booked: "Telah ditempah",
    cancelled: "Dibatalkan",
    withWho: "bersama {name}",
    fromTeam: "Daripada pasukan {business}",
    inPerson: "Seseorang dari {business} sedang membalas",
    addToCalendar: "Tambah ke kalendar",
    changeBooking: "Ubah atau batal",
    directions: "Arah ke sini",
  },
  ar: {
    askUs: "اسألنا عن أي شيء",
    chatWith: "تحدث مع {name}",
    openNow: "مفتوح الآن",
    closesAt: "يغلق {time}",
    closedNow: "مغلق",
    opensAt: "يفتح {day} {time}",
    closedToday: "مغلق اليوم",
    services: "الخدمات والأسعار",
    hours: "ساعات العمل",
    findUs: "موقعنا",
    callUs: "اتصل",
    from: "من",
    minutes: "{n} دقيقة",
    askAboutIt: "اسأل عن هذا",
    typeMessage: "اكتب رسالة",
    send: "إرسال",
    poweredNote: "ردود فورية، ليلاً أو نهاراً.",
    today: "اليوم",
    days: ["الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت","الأحد"],
    bookNow: "احجز موعداً",
    close: "إغلاق",
    speak: "تحدّث",
    listening: "أستمع إليك…",
    soundOn: "قراءة الردود بصوت",
    soundOff: "الصوت متوقف",
    micBlocked: "الميكروفون غير مسموح. اكتب رسالتك.",
    booked: "تم الحجز",
    cancelled: "تم الإلغاء",
    withWho: "مع {name}",
    fromTeam: "من فريق {business}",
    inPerson: "أحد أفراد {business} يرد عليك",
    addToCalendar: "أضف إلى التقويم",
    changeBooking: "تعديل أو إلغاء",
    directions: "الاتجاهات",
  },
  zh: {
    // The joiner keeps 问题 on one line when the heading wraps.
    askUs: "有任何问\u2060题都可以问",
    chatWith: "与 {name} 对话",
    openNow: "现正营业",
    closesAt: "{time} 关门",
    closedNow: "休息中",
    opensAt: "{day} {time} 开门",
    closedToday: "今日休息",
    services: "服务与价格",
    hours: "营业时间",
    findUs: "地址",
    callUs: "致电",
    from: "起",
    minutes: "{n} 分钟",
    askAboutIt: "询问此项",
    typeMessage: "输入信息",
    send: "发送",
    poweredNote: "全天候即时回复。",
    today: "今天",
    days: ["星期一","星期二","星期三","星期四","星期五","星期六","星期日"],
    bookNow: "预约",
    close: "关闭",
    speak: "说话",
    listening: "正在聆听…",
    soundOn: "朗读回复",
    soundOff: "声音已关闭",
    micBlocked: "麦克风未获允许，请输入文字。",
    booked: "预约成功",
    cancelled: "已取消",
    withWho: "由 {name} 接待",
    fromTeam: "来自 {business} 团队",
    inPerson: "{business} 的工作人员正在回复",
    addToCalendar: "添加到日历",
    changeBooking: "更改或取消",
    directions: "路线",
  },
};

export function isRtl(code: LangCode): boolean {
  return LANGUAGES.find(l => l.code === code)?.rtl === true;
}

/** Replace {placeholders} in a copy string. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Guess a starting language from the browser, falling back to English. */
export function detectLang(): LangCode {
  if (typeof navigator === "undefined") return "en";
  const tags = navigator.languages ?? [navigator.language];
  for (const tag of tags) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "ar") return "ar";
    if (base === "ms" || base === "id") return "ms";
    if (base === "zh") return "zh";
    if (base === "en") return "en";
  }
  return "en";
}
