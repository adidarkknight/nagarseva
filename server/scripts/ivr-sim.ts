import 'dotenv/config';
import { getDb } from '../db';
import { handleIvrDtmfStep } from '../adapters/telephonySmsAdapter';

function main() {
  getDb();
  const phone = process.argv[2] || '+919826011001';
  const steps: Array<{ digit: string; voiceText?: string; label: string }> = [
    { digit: '7', label: 'Main Menu (English)' },
    { digit: '1', label: 'Language Menu' },
    { digit: '1', label: 'Switch Language -> Hindi' },
    { digit: '2', voiceText: 'Bhagirathpura Sector B pipe leakage urgent', label: 'File Voice Complaint' },
    { digit: '3', label: 'Track Latest Caller Complaint' },
    { digit: '4', label: 'Order 5000L Water Tanker' },
    { digit: '5', label: 'Emergency Helplines' },
    { digit: '6', label: 'Ward Statistics' },
  ];

  console.log(`\nNagarSeva 1800 IVR Simulator — Caller: ${phone}\n`);
  for (const s of steps) {
    const out = handleIvrDtmfStep({ phone, digit: s.digit, voiceText: s.voiceText });
    console.log(`[DTMF ${s.digit}] ${s.label} (${out.lang}, provider=${out.provider})`);
    console.log(`  Prompt: ${out.prompt}`);
    if (out.actionResult && Object.keys(out.actionResult).length > 0) {
      console.log(`  Action: ${JSON.stringify(out.actionResult)}`);
    }
  }
}

main();
