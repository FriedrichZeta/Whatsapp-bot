// Helpers for linking the bot with an 8-digit pairing code instead of a QR code.
import readline from 'node:readline';

/** Cleans a phone number like "+62 812-3456-7890". Returns { number } or { error }. */
export function cleanNumber(input) {
  const number = String(input || '').replace(/\D/g, '');
  if (!number) return { error: 'No number given.' };
  if (number.startsWith('0')) {
    return { error: `"${number}" starts with 0. Use the country code instead, like 62812... for Indonesia or 1555... for the US.` };
  }
  if (number.length < 8 || number.length > 15) return { error: `"${number}" doesn't look like a full phone number with country code.` };
  return { number };
}

/** "ABCD1234" → "ABCD-1234", easier to read and type. */
export const formatCode = (code) => (code && code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/**
 * Asks for the bot's number in the console until a valid one is typed.
 * Resolves null if there is no console input (for example, a host without a console).
 */
export function askNumber({ input = process.stdin, output = process.stdout } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input, output, terminal: false });
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      rl.close();
      resolve(value);
    };
    const prompt = () => output.write("📞 Type the bot's WhatsApp number with country code (example: 6281234567890), then press Enter:\n> ");
    rl.on('line', (line) => {
      const { number, error } = cleanNumber(line);
      if (number) return finish(number);
      output.write(`❌ ${error}\n`);
      return prompt();
    });
    rl.on('close', () => finish(null));
    prompt();
  });
}
