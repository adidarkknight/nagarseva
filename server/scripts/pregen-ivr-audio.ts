import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { SUPPORTED_LANGS, type SupportedLang } from '../config';
import { synthesizeSpeechWithAdapter } from '../adapters/llmAdapter';

const IVR_PROMPTS: Record<SupportedLang, string> = {
  en: 'Welcome to NagarSeva 1800 helpline. Press 1 for language, 2 to file a complaint, 3 to track ticket, or 4 for water tanker.',
  hi: 'नगरसेवा 1800 हेल्पलाइन में स्वागत है। भाषा के लिए 1, शिकायत दर्ज करने के लिए 2, स्थिति जानने के लिए 3, या टैंकर के लिए 4 दबाएं।',
  mr: 'नगरसेवा 1800 हेल्पलाइनवर स्वागत आहे. भाषेसाठी 1, तक्रार नोंदवण्यासाठी 2, स्थिती पाहण्यासाठी 3, किंवा टँकरसाठी 4 दाबा.',
  ta: 'நகர்சேவா 1800 உதவி மையத்திற்கு வரவேற்கிறோம். மொழிக்கு 1, புகார் அளிக்க 2, நிலை அறிய 3, டேங்கருக்கு 4 அழுத்தவும்.',
  te: 'నగర్‌సేవా 1800 హెల్ప్‌లైన్‌కు స్వాగతం. భాష కోసం 1, ఫిర్యాదు కోసం 2, స్థితి కోసం 3, ట్యాంకర్ కోసం 4 నొక్కండి.',
  bn: 'নগরসেবা 1800 হেল্পলাইনে স্বাগতম। ভাষার জন্য 1, অভিযোগের জন্য 2, স্ট্যাটাসের জন্য 3, ট্যাঙ্কারের জন্য 4 চাপুন।',
  gu: 'નગરસેવા 1800 હેલ્પલાઇનમાં સ્વાગત છે. ભાષા માટે 1, ફરિયાદ માટે 2, સ્ટેટસ માટે 3, ટેન્કર માટે 4 દબાવો.',
  pa: 'ਨਗਰਸੇਵਾ 1800 ਹੈਲਪਲਾਈਨ ਵਿੱਚ ਸਵਾਗਤ ਹੈ। ਭਾਸ਼ਾ ਲਈ 1, ਸ਼ਿਕਾਇਤ ਲਈ 2, ਸਥਿਤੀ ਲਈ 3, ਟੈਂਕਰ ਲਈ 4 ਦਬਾਓ।',
};

async function main() {
  const outDir = path.resolve(process.cwd(), 'data', 'ivr-audio');
  fs.mkdirSync(outDir, { recursive: true });
  const manifest: Record<string, { provider: string; mimeType: string; file?: string; text: string }> = {};

  for (const lang of SUPPORTED_LANGS) {
    const text = IVR_PROMPTS[lang];
    const tts = await synthesizeSpeechWithAdapter({ text, lang });
    if (tts.audioBase64) {
      const file = `welcome-${lang}.wav`;
      fs.writeFileSync(path.join(outDir, file), Buffer.from(tts.audioBase64, 'base64'));
      manifest[lang] = { provider: tts.provider, mimeType: tts.mimeType || 'audio/wav', file, text };
    } else {
      manifest[lang] = { provider: tts.provider, mimeType: 'text/plain', text };
    }
  }

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), manifest }, null, 2));
  console.log(`Pre-generated 8-language IVR audio manifest at ${path.join(outDir, 'manifest.json')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
