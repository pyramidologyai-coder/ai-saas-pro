/**
 * The words on the small pages a customer is sent to: their booking (/b), their
 * account (/my), a review (/review) and unsubscribe (/u). Four languages, the
 * same four as the business's own page (lib/i18n.ts).
 *
 * The language comes from ?lang= on the link, then from the last one chosen on
 * this device, then from the browser. No switch on the page: these are opened
 * once, to do one thing.
 */
import { useEffect, useState } from "react";
import { detectLang, fill as put, isRtl, LANGUAGES, type LangCode } from "@/lib/i18n";

const LOCALE: Record<LangCode, string> = { en: "en-GB", ms: "ms-MY", ar: "ar-u-nu-latn", zh: "zh-CN" };
const KEPT = "automology-lang";

export type { LangCode };

/**
 * Fill the {gaps}. Names, addresses and numbers are mostly in English whatever
 * the page is in, so each keeps its own direction inside an Arabic line.
 */
export const fill = (s: string, vars: Record<string, string | number>) =>
  put(s, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, `\u2068${v}\u2069`])));

/** Null until it is known, so a page never flashes in English first. */
export function useCustomerLang(): LangCode | null {
  const [lang, setLang] = useState<LangCode | null>(null);
  useEffect(() => {
    const known = (s: string | null) => LANGUAGES.find(l => l.code === s)?.code;
    const asked = known(new URLSearchParams(window.location.search).get("lang"));
    let kept: LangCode | undefined;
    try {
      if (asked) localStorage.setItem(KEPT, asked);
      kept = known(localStorage.getItem(KEPT));
    } catch { /* private mode */ }
    const l = asked ?? kept ?? detectLang();
    document.documentElement.lang = l;
    setLang(l);
  }, []);
  return lang;
}

/** A sentence with {phone} in it, the number made into a link to ring it. */
export function WithPhone({ text, phone }: { text: string; phone: string }) {
  const [before, after] = text.split("{phone}");
  return <>{before}<a dir="ltr" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>{after}</>;
}

export const dirOf = (lang: LangCode | null) => (lang && isRtl(lang) ? "rtl" : "ltr") as "rtl" | "ltr";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A date the database wrote in English ("Tuesday 29 Dec 2026, 15:00"), in the
 * reader's language. It is already the time at the business, so it is read as
 * plain numbers and never converted: a customer travelling must see the time on
 * the clinic's clock. Anything unexpected is shown as it came.
 */
export function localWhen(text: string | null | undefined, lang: LangCode): string {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (lang === "en") return s;
  const m = /(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})(?:, (\d{2}:\d{2}))?$/.exec(s);
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  if (!m || month < 0) return s;
  const day = new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
  const date = new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone: "UTC", day: "numeric", month: "long", year: "numeric", ...(m[4] ? { weekday: "long" as const } : {}),
  }).format(day);
  // The isolate keeps 15:00 from being turned round inside an Arabic line.
  return m[4] ? `${date}${lang === "ar" ? "، " : lang === "zh" ? " " : ", "}\u2066${m[4]}\u2069` : date;
}

/** The label on a day button, from a plain calendar date. */
export function dayLabel(iso: string, lang: LangCode): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
    .format(new Date(`${iso}T00:00:00Z`));
}

/** On its own so that the business's page, which links there, needn't carry the rest. */
export const ACCOUNT_LINK: Record<LangCode, string> = {
  en: "Your appointments", ms: "Temujanji anda", ar: "مواعيدك", zh: "您的预约",
};

const en = {
  // shared
  call: "Call {business}", down: "Something went wrong", downBody: "This is our fault, not yours. Please try again in a few minutes.",
  offline: "Couldn't reach the server. Please try again.", failed: "That didn't work. Please try again.",
  service: "Service", withWho: "With", price: "Price", back: "Back",
  // a booking
  noBooking: "We couldn't find that appointment",
  noBookingBody: "The link may be old, or cut short. If you need to change something, please call the business directly.",
  cancelled: "Cancelled", past: "Past appointment", confirmed: "Confirmed", booked: "Booked", completed: "Completed", no_show: "Missed",
  length: "Length", minutes: "{n} minutes", changeTime: "Change the time", cancelIt: "Cancel it",
  tooClose: "It's too close to your appointment to change it here.", pleaseCall: "Please call us on {phone}.",
  cancelAsk: "Cancel this appointment?", reason: "Reason (optional)", cancelling: "Cancelling…", yesCancel: "Yes, cancel it", keepIt: "Keep it",
  pickDay: "Pick a new day, then a time.", checking: "Checking…", nothingFree: "Nothing free that day. Try another.",
  isCancelled: "Your appointment is cancelled.", moved: "Moved to {when}. We'll confirm shortly.",
  elseCall: "Anything else, call us on {phone}.", thanksKnow: "Thanks for letting us know.", allMine: "See all your appointments",
  whyTooLate: "It's too close to the appointment to change it online.", whyFull: "That time has just gone. Try another.",
  whyTaken: "Someone took that slot. Pick another time.", whyClosed: "We're closed that day.", whyHours: "That's outside our opening hours.",
  whyDone: "This appointment can no longer be changed.",
  // the account
  title: ACCOUNT_LINK.en, askEmail: "Enter the email address you booked with, and we'll send you a code.",
  emailBox: "you@email.com", sendCode: "Send me a code", sending: "Sending…",
  codeLede: "If {contact} has a booking here, a six-digit code should reach it within a minute or two. It works for fifteen minutes.",
  codeNothing: "Nothing arrived? Check your spam folder, and that this is the address you booked with.",
  codeCall: "You can also call us on {phone}.",
  signIn: "Sign in", signingIn: "Checking…", otherEmail: "Use a different email",
  emailOnly: "Codes can only be sent by email for now. Please enter an email address.",
  cannotSend: "We can't send sign-in codes at the moment.",
  cannotSendBody: "Signing in needs a code by email, and our email isn't working yet. No code has been sent.",
  cannotSendCall: "To check or change an appointment, please call us on {phone}.",
  cannotSendLink: "If you have the link to your booking, it still works.",
  badCode: "That code didn't match.", codeExpired: "That code has expired. Ask for a new one.", codeTries: "Too many tries. Ask for a new code.",
  noAccount: "No account needed. We only ever show appointments booked with the address you enter.",
  hello: "Hello", helloName: "Hello {name}", visitOne: "1 visit", visitMany: "{n} visits", signOut: "Sign out", comingUp: "Coming up", nothingBooked: "Nothing booked.",
  bookOne: "Book an appointment", status: "Status", change: "Change or cancel", before: "Before", visit: "Visit", invoices: "Invoices",
  paid: "Paid", unpaid: "Unpaid", void: "Void", refunded: "Refunded",
  // a review
  howWasIt: "How was it?", youSaw: "You saw {name}.", oneTap: "One tap is enough.", stars: "{n} out of 5",
  yourVisit: "Your visit", whatWrong: "Sorry to hear that. What went wrong? It goes straight to the owner.",
  optional: "Optional, but it helps", send: "Send",
  notYet: "Not yet", notYetBody: "You can rate your visit to {business} once it has happened.", bookedFor: "It is booked for {when}.",
  visitCancelled: "This visit was cancelled", visitMissed: "This visit didn't happen", nothingToRate: "There's nothing to rate.",
  noVisit: "We couldn't find that visit", noVisitBody: "The link may be old. Nothing to worry about.",
  thanks: "Thank you", thanksTell: "Thank you for telling us", glad: "We're glad it went well. See you next time.",
  sorry: "We're sorry it wasn't better. {business} has been told, so they can put it right.", passedOn: "We've passed this on to {business}.",
  // unsubscribe
  badLink: "This link doesn't work", badLinkBody: "It may have been cut short. Try opening it from the email again.",
  stopAsk: "Stop these emails?",
  stopBody: "You won't get offers, review requests or appointment reminders from {business} by email. Any booking you have stays as it is.",
  stop: "Unsubscribe", stopping: "Unsubscribing…", stopped: "You're unsubscribed",
  stoppedBody: "{business} won't send you any more automatic emails.",
};

export type CustomerWords = typeof en;

export const WORDS: Record<LangCode, CustomerWords> = {
  en,
  ms: {
    call: "Telefon {business}", down: "Ada masalah", downBody: "Ini masalah di pihak kami, bukan anda. Sila cuba lagi sebentar lagi.",
    offline: "Tidak dapat menghubungi pelayan. Sila cuba lagi.", failed: "Tidak berjaya. Sila cuba lagi.",
    service: "Perkhidmatan", withWho: "Bersama", price: "Harga", back: "Kembali",
    noBooking: "Temujanji itu tidak dijumpai",
    noBookingBody: "Pautan ini mungkin sudah lama atau terpotong. Jika anda perlu mengubah sesuatu, sila telefon perniagaan itu terus.",
    cancelled: "Dibatalkan", past: "Temujanji lepas", confirmed: "Disahkan", booked: "Telah ditempah", completed: "Selesai", no_show: "Tidak hadir",
    length: "Tempoh", minutes: "{n} minit", changeTime: "Tukar masa", cancelIt: "Batalkan",
    tooClose: "Temujanji anda sudah terlalu hampir untuk diubah di sini.", pleaseCall: "Sila telefon kami di {phone}.",
    cancelAsk: "Batalkan temujanji ini?", reason: "Sebab (pilihan)", cancelling: "Membatalkan…", yesCancel: "Ya, batalkan", keepIt: "Kekalkan",
    pickDay: "Pilih hari baharu, kemudian masa.", checking: "Menyemak…", nothingFree: "Tiada masa kosong pada hari itu. Cuba hari lain.",
    isCancelled: "Temujanji anda telah dibatalkan.", moved: "Ditukar ke {when}. Kami akan sahkan sebentar lagi.",
    elseCall: "Untuk hal lain, telefon kami di {phone}.", thanksKnow: "Terima kasih kerana memaklumkan kami.", allMine: "Lihat semua temujanji anda",
    whyTooLate: "Temujanji sudah terlalu hampir untuk diubah dalam talian.", whyFull: "Masa itu baru sahaja diambil. Cuba masa lain.",
    whyTaken: "Slot itu sudah diambil. Pilih masa lain.", whyClosed: "Kami tutup pada hari itu.", whyHours: "Masa itu di luar waktu operasi kami.",
    whyDone: "Temujanji ini tidak boleh diubah lagi.",
    title: ACCOUNT_LINK.ms, askEmail: "Masukkan alamat e-mel yang anda gunakan semasa membuat tempahan. Kami akan menghantar kod.",
    emailBox: "anda@email.com", sendCode: "Hantar kod", sending: "Menghantar…",
    codeLede: "Jika {contact} mempunyai tempahan di sini, kod enam digit sepatutnya sampai dalam satu atau dua minit. Kod sah selama lima belas minit.",
    codeNothing: "Tiada apa-apa diterima? Semak folder spam, dan pastikan ini alamat yang anda gunakan semasa menempah.",
    codeCall: "Anda juga boleh menelefon kami di {phone}.",
    signIn: "Log masuk", signingIn: "Menyemak…", otherEmail: "Guna e-mel lain",
    emailOnly: "Buat masa ini kod hanya boleh dihantar melalui e-mel. Sila masukkan alamat e-mel.",
    cannotSend: "Kami tidak dapat menghantar kod buat masa ini.",
    cannotSendBody: "Log masuk memerlukan kod melalui e-mel, dan e-mel kami belum berfungsi. Tiada kod telah dihantar.",
    cannotSendCall: "Untuk menyemak atau mengubah temujanji, sila telefon kami di {phone}.",
    cannotSendLink: "Jika anda ada pautan tempahan anda, pautan itu masih berfungsi.",
    badCode: "Kod itu tidak sepadan.", codeExpired: "Kod itu sudah tamat tempoh. Minta kod baharu.", codeTries: "Terlalu banyak percubaan. Minta kod baharu.",
    noAccount: "Tidak perlu akaun. Kami hanya menunjukkan temujanji yang ditempah dengan alamat yang anda masukkan.",
    hello: "Helo", helloName: "Helo {name}", visitOne: "1 lawatan", visitMany: "{n} lawatan", signOut: "Log keluar", comingUp: "Akan datang", nothingBooked: "Tiada tempahan.",
    bookOne: "Buat temujanji", status: "Status", change: "Ubah atau batal", before: "Sebelum ini", visit: "Lawatan", invoices: "Invois",
    paid: "Dibayar", unpaid: "Belum dibayar", void: "Terbatal", refunded: "Dipulangkan",
    howWasIt: "Bagaimana lawatan anda?", youSaw: "Anda berjumpa {name}.", oneTap: "Satu ketikan sudah memadai.", stars: "{n} daripada 5",
    yourVisit: "Lawatan anda", whatWrong: "Maaf mendengarnya. Apa yang tidak kena? Ini terus sampai kepada pemilik.",
    optional: "Pilihan, tetapi membantu", send: "Hantar",
    notYet: "Belum lagi", notYetBody: "Anda boleh menilai lawatan ke {business} selepas ia berlangsung.", bookedFor: "Ia ditempah pada {when}.",
    visitCancelled: "Lawatan ini telah dibatalkan", visitMissed: "Lawatan ini tidak berlangsung", nothingToRate: "Tiada apa-apa untuk dinilai.",
    noVisit: "Lawatan itu tidak dijumpai", noVisitBody: "Pautan ini mungkin sudah lama. Tiada apa yang perlu dirisaukan.",
    thanks: "Terima kasih", thanksTell: "Terima kasih kerana memberitahu kami", glad: "Kami gembira semuanya baik. Jumpa lagi.",
    sorry: "Maaf kerana ia tidak memuaskan. {business} telah dimaklumkan supaya mereka boleh membetulkannya.", passedOn: "Kami telah menyampaikannya kepada {business}.",
    badLink: "Pautan ini tidak berfungsi", badLinkBody: "Pautan mungkin terpotong. Cuba buka semula dari e-mel.",
    stopAsk: "Hentikan e-mel ini?",
    stopBody: "Anda tidak akan menerima tawaran, permintaan ulasan atau peringatan temujanji daripada {business} melalui e-mel. Tempahan anda kekal seperti biasa.",
    stop: "Berhenti melanggan", stopping: "Memproses…", stopped: "Anda telah berhenti melanggan",
    stoppedBody: "{business} tidak akan menghantar e-mel automatik kepada anda lagi.",
  },
  ar: {
    call: "اتصل بـ {business}", down: "حدث خطأ ما", downBody: "الخطأ من جهتنا وليس منك. حاول مرة أخرى بعد بضع دقائق.",
    offline: "تعذّر الوصول إلى الخادم. حاول مرة أخرى.", failed: "لم ينجح ذلك. حاول مرة أخرى.",
    service: "الخدمة", withWho: "مع", price: "السعر", back: "رجوع",
    noBooking: "لم نجد هذا الموعد",
    noBookingBody: "قد يكون الرابط قديماً أو غير مكتمل. إذا أردت تغيير شيء، فاتصل بالمنشأة مباشرة.",
    cancelled: "ملغى", past: "موعد سابق", confirmed: "مؤكد", booked: "محجوز", completed: "مكتمل", no_show: "لم يتم الحضور",
    length: "المدة", minutes: "{n} دقيقة", changeTime: "تغيير الوقت", cancelIt: "إلغاء الموعد",
    tooClose: "اقترب موعدك كثيراً ولا يمكن تغييره من هنا.", pleaseCall: "يرجى الاتصال بنا على {phone}.",
    cancelAsk: "هل تريد إلغاء هذا الموعد؟", reason: "السبب (اختياري)", cancelling: "جارٍ الإلغاء…", yesCancel: "نعم، ألغِه", keepIt: "إبقاء الموعد",
    pickDay: "اختر يوماً جديداً ثم وقتاً.", checking: "جارٍ التحقق…", nothingFree: "لا يوجد وقت متاح في هذا اليوم. جرّب يوماً آخر.",
    isCancelled: "تم إلغاء موعدك.", moved: "تم نقل الموعد إلى {when}. سنؤكده قريباً.",
    elseCall: "لأي شيء آخر، اتصل بنا على {phone}.", thanksKnow: "شكراً لإبلاغنا.", allMine: "عرض جميع مواعيدك",
    whyTooLate: "اقترب الموعد كثيراً ولا يمكن تغييره عبر الإنترنت.", whyFull: "حُجز هذا الوقت للتو. جرّب وقتاً آخر.",
    whyTaken: "حجز شخص آخر هذا الوقت. اختر وقتاً آخر.", whyClosed: "نحن مغلقون في ذلك اليوم.", whyHours: "هذا الوقت خارج ساعات العمل.",
    whyDone: "لم يعد من الممكن تغيير هذا الموعد.",
    title: ACCOUNT_LINK.ar, askEmail: "أدخل البريد الإلكتروني الذي حجزت به وسنرسل إليك رمزاً.",
    emailBox: "you@email.com", sendCode: "أرسل لي رمزاً", sending: "جارٍ الإرسال…",
    codeLede: "إذا كان لدى {contact} حجز هنا، فمن المفترض أن يصل رمز من ستة أرقام خلال دقيقة أو دقيقتين. الرمز صالح لمدة خمس عشرة دقيقة.",
    codeNothing: "لم يصلك شيء؟ تحقق من مجلد الرسائل غير المرغوب فيها، وتأكد من أن هذا هو العنوان الذي حجزت به.",
    codeCall: "يمكنك أيضاً الاتصال بنا على {phone}.",
    signIn: "تسجيل الدخول", signingIn: "جارٍ التحقق…", otherEmail: "استخدام بريد إلكتروني آخر",
    emailOnly: "يمكن إرسال الرموز بالبريد الإلكتروني فقط حالياً. أدخل عنوان بريد إلكتروني.",
    cannotSend: "لا يمكننا إرسال رموز الدخول حالياً.",
    cannotSendBody: "يتطلب تسجيل الدخول رمزاً عبر البريد الإلكتروني، وبريدنا لا يعمل بعد. لم يُرسل أي رمز.",
    cannotSendCall: "للاطلاع على موعد أو تغييره، اتصل بنا على {phone}.",
    cannotSendLink: "إذا كان لديك رابط حجزك، فهو ما زال يعمل.",
    badCode: "الرمز غير صحيح.", codeExpired: "انتهت صلاحية الرمز. اطلب رمزاً جديداً.", codeTries: "محاولات كثيرة. اطلب رمزاً جديداً.",
    noAccount: "لا حاجة إلى حساب. نعرض فقط المواعيد المحجوزة بالعنوان الذي تدخله.",
    hello: "مرحباً", helloName: "مرحباً {name}", visitOne: "زيارة واحدة", visitMany: "عدد الزيارات: {n}", signOut: "تسجيل الخروج", comingUp: "المواعيد القادمة", nothingBooked: "لا توجد حجوزات.",
    bookOne: "احجز موعداً", status: "الحالة", change: "تعديل أو إلغاء", before: "المواعيد السابقة", visit: "زيارة", invoices: "الفواتير",
    paid: "مدفوعة", unpaid: "غير مدفوعة", void: "لاغية", refunded: "مُستردة",
    howWasIt: "كيف كانت زيارتك؟", youSaw: "قابلت {name}.", oneTap: "نقرة واحدة تكفي.", stars: "{n} من 5",
    yourVisit: "زيارتك", whatWrong: "نأسف لذلك. ما الذي حدث؟ ستصل رسالتك إلى المالك مباشرة.",
    optional: "اختياري، لكنه يساعدنا", send: "إرسال",
    notYet: "ليس بعد", notYetBody: "يمكنك تقييم زيارتك إلى {business} بعد أن تتم.", bookedFor: "الموعد محجوز في {when}.",
    visitCancelled: "أُلغيت هذه الزيارة", visitMissed: "لم تتم هذه الزيارة", nothingToRate: "لا يوجد ما يمكن تقييمه.",
    noVisit: "لم نجد هذه الزيارة", noVisitBody: "قد يكون الرابط قديماً. لا داعي للقلق.",
    thanks: "شكراً لك", thanksTell: "شكراً لإخبارنا", glad: "يسعدنا أن كل شيء سار على ما يرام. نراك قريباً.",
    sorry: "نأسف لأن الزيارة لم تكن أفضل. أبلغنا {business} لتصحيح الأمر.", passedOn: "نقلنا رأيك إلى {business}.",
    badLink: "هذا الرابط لا يعمل", badLinkBody: "ربما لم يكتمل الرابط. جرّب فتحه من الرسالة مرة أخرى.",
    stopAsk: "إيقاف هذه الرسائل؟",
    stopBody: "لن تصلك عروض أو طلبات تقييم أو تذكيرات بالمواعيد من {business} بالبريد الإلكتروني. تبقى حجوزاتك كما هي.",
    stop: "إلغاء الاشتراك", stopping: "جارٍ الإلغاء…", stopped: "تم إلغاء اشتراكك",
    stoppedBody: "لن يرسل إليك {business} أي رسائل تلقائية بعد الآن.",
  },
  zh: {
    call: "致电 {business}", down: "出了点问题", downBody: "这是我们的问题，与您无关。请几分钟后再试。",
    offline: "无法连接服务器，请重试。", failed: "操作未成功，请重试。",
    service: "服务", withWho: "接待人员", price: "价格", back: "返回",
    noBooking: "找不到该预约",
    noBookingBody: "链接可能已过期或不完整。如需更改，请直接致电商家。",
    cancelled: "已取消", past: "过去的预约", confirmed: "已确认", booked: "已预约", completed: "已完成", no_show: "未到",
    length: "时长", minutes: "{n} 分钟", changeTime: "更改时间", cancelIt: "取消预约",
    tooClose: "距离预约时间太近，无法在此更改。", pleaseCall: "请致电 {phone}。",
    cancelAsk: "要取消此预约吗？", reason: "原因（选填）", cancelling: "正在取消…", yesCancel: "是的，取消", keepIt: "保留",
    pickDay: "请选择新的日期和时间。", checking: "正在查询…", nothingFree: "当天没有空档，请选择其他日期。",
    isCancelled: "您的预约已取消。", moved: "已改至 {when}。我们会尽快确认。",
    elseCall: "如有其他需要，请致电 {phone}。", thanksKnow: "谢谢您告知我们。", allMine: "查看您的所有预约",
    whyTooLate: "距离预约时间太近，无法在线更改。", whyFull: "该时段刚被预约，请选择其他时间。",
    whyTaken: "该时段已被他人预约，请选择其他时间。", whyClosed: "当天我们休息。", whyHours: "该时间不在营业时间内。",
    whyDone: "此预约已无法更改。",
    title: ACCOUNT_LINK.zh, askEmail: "请输入您预约时使用的电子邮箱，我们会发送验证码。",
    emailBox: "you@email.com", sendCode: "发送验证码", sending: "正在发送…",
    codeLede: "如果 {contact} 在此有预约，六位数验证码应会在一两分钟内送达，十五分钟内有效。",
    codeNothing: "没有收到？请查看垃圾邮件，并确认这是您预约时使用的邮箱。",
    codeCall: "您也可以致电 {phone}。",
    signIn: "登录", signingIn: "正在验证…", otherEmail: "使用其他邮箱",
    emailOnly: "目前只能通过电子邮件发送验证码，请输入邮箱地址。",
    cannotSend: "目前无法发送登录验证码。",
    cannotSendBody: "登录需要通过电子邮件接收验证码，而我们的邮件功能尚未开通。未发送任何验证码。",
    cannotSendCall: "如需查看或更改预约，请致电 {phone}。",
    cannotSendLink: "如果您有预约链接，仍可正常使用。",
    badCode: "验证码不正确。", codeExpired: "验证码已过期，请重新获取。", codeTries: "尝试次数过多，请重新获取验证码。",
    noAccount: "无需注册账号。我们只显示用您输入的邮箱所做的预约。",
    hello: "您好", helloName: "{name}，您好", visitOne: "到访 1 次", visitMany: "到访 {n} 次", signOut: "退出登录", comingUp: "即将到来", nothingBooked: "暂无预约。",
    bookOne: "预约", status: "状态", change: "更改或取消", before: "过往记录", visit: "到访", invoices: "发票",
    paid: "已付款", unpaid: "未付款", void: "已作废", refunded: "已退款",
    howWasIt: "这次体验如何？", youSaw: "由 {name} 接待。", oneTap: "轻点一下即可。", stars: "{n} 分（满分 5 分）",
    yourVisit: "您的到访", whatWrong: "很抱歉。哪里不满意？您的意见会直接送达店主。",
    optional: "选填，但对我们很有帮助", send: "发送",
    notYet: "时间未到", notYetBody: "到访 {business} 之后即可评价。", bookedFor: "预约日期为 {when}。",
    visitCancelled: "此次预约已取消", visitMissed: "此次到访未发生", nothingToRate: "没有可评价的内容。",
    noVisit: "找不到该次到访", noVisitBody: "链接可能已过期，无需担心。",
    thanks: "谢谢您", thanksTell: "谢谢您告诉我们", glad: "很高兴您满意，期待再次见到您。",
    sorry: "很抱歉未能让您满意。我们已通知 {business}，以便他们改进。", passedOn: "我们已转告 {business}。",
    badLink: "此链接无效", badLinkBody: "链接可能不完整，请从邮件中重新打开。",
    stopAsk: "停止接收这些邮件？",
    stopBody: "您将不再收到 {business} 的优惠、评价邀请或预约提醒邮件。已有的预约不受影响。",
    stop: "取消订阅", stopping: "正在处理…", stopped: "您已取消订阅",
    stoppedBody: "{business} 不会再向您发送自动邮件。",
  },
};
