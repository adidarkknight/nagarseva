import type { SupportedLang } from '../config';

export type SmsTemplateKey =
  | 'otp'
  | 'password_reset_otp'
  | 'kyc_approved'
  | 'kyc_rejected'
  | 'ticket_created'
  | 'tanker_update';

export const DLT_TEMPLATE_IDS: Record<SmsTemplateKey, string> = {
  otp: process.env.DLT_TEMPLATE_OTP || 'DLT-NS-OTP-01',
  password_reset_otp: process.env.DLT_TEMPLATE_PWD_RESET || 'DLT-NS-PWD-01',
  kyc_approved: process.env.DLT_TEMPLATE_KYC_APPROVED || 'DLT-NS-KYC-OK-01',
  kyc_rejected: process.env.DLT_TEMPLATE_KYC_REJECTED || 'DLT-NS-KYC-REJ-01',
  ticket_created: process.env.DLT_TEMPLATE_TICKET || 'DLT-NS-CMP-01',
  tanker_update: process.env.DLT_TEMPLATE_TANKER || 'DLT-NS-WTR-01',
};

const SMS_TEMPLATES: Record<SmsTemplateKey, Record<SupportedLang, (p: Record<string, string | number>) => string>> = {
  otp: {
    en: (p) => `NagarSeva OTP: ${p.code}. Valid for 10 minutes. Do not share with anyone.`,
    hi: (p) => `नगरसेवा OTP: ${p.code}। 10 मिनट के लिए मान्य। इसे किसी के साथ साझा न करें।`,
    mr: (p) => `नगरसेवा OTP: ${p.code}. 10 मिनिटांसाठी वैध. कोणाशीही शेअर करू नका.`,
    ta: (p) => `நகரசேவா OTP: ${p.code}. 10 நிமிடங்கள் செல்லுபடியாகும். யாருடனும் பகிர வேண்டாம்.`,
    te: (p) => `నగరసేవ OTP: ${p.code}. 10 నిమిషాలు చెల్లుతుంది. ఎవరితోనూ పంచుకోకండి.`,
    bn: (p) => `নগরসেবা OTP: ${p.code}। ১০ মিনিটের জন্য বৈধ। কারো সাথে শেয়ার করবেন না।`,
    gu: (p) => `નગરસેવા OTP: ${p.code}. 10 મિનિટ માટે માન્ય. કોઈની સાથે શેર કરશો નહીં.`,
    pa: (p) => `ਨਗਰਸੇਵਾ OTP: ${p.code}। 10 ਮਿੰਟਾਂ ਲਈ ਵੈਧ। ਕਿਸੇ ਨਾਲ ਸਾਂਝਾ ਨਾ ਕਰੋ।`,
  },
  password_reset_otp: {
    en: (p) => `NagarSeva Password Reset OTP: ${p.code}. Valid for 10 minutes.`,
    hi: (p) => `नगरसेवा पासवर्ड रीसेट OTP: ${p.code}। 10 मिनट के लिए मान्य।`,
    mr: (p) => `नगरसेवा पासवर्ड रीसेट OTP: ${p.code}. 10 मिनिटांसाठी वैध.`,
    ta: (p) => `நகரசேவா கடவுச்சொல் மீட்டமைப்பு OTP: ${p.code}. 10 நிமிடங்கள் செல்லுபடியாகும்.`,
    te: (p) => `నగరసేవ పాస్‌వర్డ్ రీసెట్ OTP: ${p.code}. 10 నిమిషాలు చెల్లుతుంది.`,
    bn: (p) => `নগরসেবা পাসওয়ার্ড রিসেট OTP: ${p.code}। ১০ মিনিটের জন্য বৈধ।`,
    gu: (p) => `નગરસેવા પાસવર્ડ રીસેટ OTP: ${p.code}. 10 મિનિટ માટે માન્ય.`,
    pa: (p) => `ਨਗਰਸੇਵਾ ਪਾਸਵਰਡ ਰੀਸੈੱਟ OTP: ${p.code}। 10 ਮਿੰਟਾਂ ਲਈ ਵੈਧ।`,
  },
  kyc_approved: {
    en: () => `NagarSeva: Your identity verification (KYC) is approved. You can now file complaints and order tankers.`,
    hi: () => `नगरसेवा: आपका पहचान सत्यापन (KYC) स्वीकृत हो गया है। अब आप शिकायत और टैंकर बुक कर सकते हैं।`,
    mr: () => `नगरसेवा: तुमची ओळख पडताळणी (KYC) मंजूर झाली आहे. आता तुम्ही तक्रार आणि टँकर बुक करू शकता.`,
    ta: () => `நகரசேவா: உங்கள் KYC சரிபார்ப்பு அங்கீகரிக்கப்பட்டது. இப்போது புகார்கள் மற்றும் டேங்கர் பதிவு செய்யலாம்.`,
    te: () => `నగరసేవ: మీ KYC ధృవీకరణ ఆమోదించబడింది. ఇప్పుడు మీరు ఫిర్యాదులు మరియు ట్యాంకర్లు బుక్ చేయవచ్చు.`,
    bn: () => `নগরসেবা: আপনার KYC যাচাইকরণ অনুমোদিত হয়েছে। এখন আপনি অভিযোগ ও ট্যাঙ্কার বুক করতে পারবেন।`,
    gu: () => `નગરસેવા: તમારી KYC ચકાસણી મંજૂર થઈ છે. હવે તમે ફરિયાદ અને ટેન્કર બુક કરી શકો છો.`,
    pa: () => `ਨਗਰਸੇਵਾ: ਤੁਹਾਡੀ KYC ਪੁਸ਼ਟੀ ਮਨਜ਼ੂਰ ਹੋ ਗਈ ਹੈ। ਹੁਣ ਤੁਸੀਂ ਸ਼ਿਕਾਇਤਾਂ ਅਤੇ ਟੈਂਕਰ ਬੁੱਕ ਕਰ ਸਕਦੇ ਹੋ।`,
  },
  kyc_rejected: {
    en: (p) => `NagarSeva: Your KYC verification was rejected. Reason: ${p.reason || 'Document mismatch'}. Please resubmit.`,
    hi: (p) => `नगरसेवा: आपका KYC सत्यापन अस्वीकृत हुआ। कारण: ${p.reason || 'दस्तावेज़ असंगत'}। कृपया पुनः अपलोड करें।`,
    mr: (p) => `नगरसेवा: तुमची KYC पडताळणी नाकारली गेली. कारण: ${p.reason || 'कागदपत्र जुळत नाही'}. कृपया पुन्हा सादर करा.`,
    ta: (p) => `நகரசேவா: உங்கள் KYC நிராகரிக்கப்பட்டது. காரணம்: ${p.reason || 'ஆவணப் பொருத்தமின்மை'}. மீண்டும் சமர்ப்பிக்கவும்.`,
    te: (p) => `నగరసేవ: మీ KYC తిరస్కరించబడింది. కారణం: ${p.reason || 'పత్రం సరిపోలలేదు'}. దయచేసి మళ్లీ సమర్పించండి.`,
    bn: (p) => `নগরসেবা: আপনার KYC প্রত্যাখ্যাত হয়েছে। কারণ: ${p.reason || 'নথির অসঙ্গতি'}। অনুগ্রহ করে পুনরায় জমা দিন।`,
    gu: (p) => `નગરસેવા: તમારી KYC નામંજૂર થઈ છે. કારણ: ${p.reason || 'દસ્તાવેજ મેળ ખાતો નથી'}. કૃપા કરીને ફરી સબમિટ કરો.`,
    pa: (p) => `ਨਗਰਸੇਵਾ: ਤੁਹਾਡੀ KYC ਰੱਦ ਕੀਤੀ ਗਈ ਹੈ। ਕਾਰਨ: ${p.reason || 'ਦਸਤਾਵੇਜ਼ ਮੇਲ ਨਹੀਂ ਖਾਂਦਾ'}। ਕਿਰਪਾ ਕਰਕੇ ਦੁਬਾਰਾ ਭੇਜੋ।`,
  },
  ticket_created: {
    en: (p) => `NagarSeva Ticket ${p.ticketId} registered in ${p.ward}. SLA: ${p.slaHours}h.`,
    hi: (p) => `नगरसेवा टिकट ${p.ticketId} (${p.ward}) दर्ज हुआ। SLA: ${p.slaHours} घंटे।`,
    mr: (p) => `नगरसेवा तक्रार ${p.ticketId} (${p.ward}) नोंदवली. SLA: ${p.slaHours} तास.`,
    ta: (p) => `நகரசேவா புகார் ${p.ticketId} (${p.ward}) பதிவு செய்யப்பட்டது. SLA: ${p.slaHours} மணி.`,
    te: (p) => `నగరసేవ ఫిర్యాదు ${p.ticketId} (${p.ward}) నమోదైంది. SLA: ${p.slaHours} గం.`,
    bn: (p) => `নগরসেবা টিকিট ${p.ticketId} (${p.ward}) নথিভুক্ত হয়েছে। SLA: ${p.slaHours} ঘণ্টা।`,
    gu: (p) => `નગરસેવા ટિકિટ ${p.ticketId} (${p.ward}) નોંધાઈ. SLA: ${p.slaHours} કલાક.`,
    pa: (p) => `ਨਗਰਸੇਵਾ ਟਿਕਟ ${p.ticketId} (${p.ward}) ਦਰਜ ਹੋਈ। SLA: ${p.slaHours} ਘੰਟੇ।`,
  },
  tanker_update: {
    en: (p) => `NagarSeva Water Tanker ${p.orderCode} (${p.litres}L) ${p.status}. Delivery OTP: ${p.otp}.`,
    hi: (p) => `नगरसेवा पानी टैंकर ${p.orderCode} (${p.litres}L) ${p.status}। डिलीवरी OTP: ${p.otp}।`,
    mr: (p) => `नगरसेवा पाण्याचा टँकर ${p.orderCode} (${p.litres}L) ${p.status}. डिलिव्हरी OTP: ${p.otp}.`,
    ta: (p) => `நகரசேவா தண்ணீர் டேங்கர் ${p.orderCode} (${p.litres}L) ${p.status}. டெலிவரி OTP: ${p.otp}.`,
    te: (p) => `నగరసేవ వాటర్ ట్యాంకర్ ${p.orderCode} (${p.litres}L) ${p.status}. డెలివరీ OTP: ${p.otp}.`,
    bn: (p) => `নগরসেবা জলের ট্যাঙ্কার ${p.orderCode} (${p.litres}L) ${p.status}। ডেলিভারি OTP: ${p.otp}।`,
    gu: (p) => `નગરસેવા પાણી ટેન્કર ${p.orderCode} (${p.litres}L) ${p.status}. ડિલિવરી OTP: ${p.otp}.`,
    pa: (p) => `ਨਗਰਸੇਵਾ ਪਾਣੀ ਟੈਂਕਰ ${p.orderCode} (${p.litres}L) ${p.status}। ਡਿਲੀਵਰੀ OTP: ${p.otp}।`,
  },
};

export function renderSmsTemplate(
  key: SmsTemplateKey,
  lang: SupportedLang,
  params: Record<string, string | number> = {}
): { body: string; dltTemplateId: string } {
  const map = SMS_TEMPLATES[key];
  const fn = map[lang] || map.en;
  return {
    body: fn(params),
    dltTemplateId: DLT_TEMPLATE_IDS[key],
  };
}
