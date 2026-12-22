// Fixed rules that work without AI. Each returns a plain-language warning.
const RULES = [
  [/\b(registration|processing|security|refundable|joining|training|visa|document(ation)?|onboarding|certificate|application|medical)\s+(fees?|deposit|charges?|payment)\b/i, "Mentions a fee or deposit. Genuine employers don't charge you to be hired."],
  [/\b(pay|send|transfer|deposit)\b.{0,40}(₹|rs\.?\s?\d|inr|aed|sar|usd|\$|upi|gpay|google pay|phonepe|paytm|western union|crypto|usdt|bank account)/i, "Asks you to send money."],
  [/\b(visit|tourist)\s+visa\b/i, "Mentions a visit or tourist visa. You can't legally work in the UAE on one."],
  [/\b(otp|cvv|atm pin|net ?banking|bank password)\b/i, "Asks about an OTP or bank secret. Never share these."],
  [/\b(original (passport|documents?|certificates?)|(submit|hand over|surrender) your passport)\b/i, "Asks for original documents. An employer shouldn't keep your passport."],
  [/\b(no interview|without (an )?interview|direct (joining|selection)|guaranteed (job|placement|selection|internship)|100% (job|placement))\b/i, "Promises selection without a real interview."],
  [/\b(within (24|12|6|2|1) ?(hours?|hrs?)|act now|urgent(ly)?|last few seats|limited seats|immediately pay)\b/i, "Pushes you to decide quickly."],
  [/[\w.+-]+@(gmail|yahoo|outlook|hotmail|rediffmail|proton(mail)?)\.\w+/i, "Uses a personal email address instead of a company one."],
  [/\b(telegram|whatsapp)\b/i, "Moves the hiring to WhatsApp or Telegram. Confirm it through the company's website."],
  [/\b(bit\.ly|tinyurl\.com|forms\.gle|docs\.google\.com\/forms|t\.me|wa\.me)\b/i, "Uses a short link or public form instead of a company page."],
  [/\b(like|review|rate)\b.{0,30}\b(videos?|hotels?|products?)\b.{0,60}\b(earn|paid|income)\b/i, "Looks like a paid-task scam."],
];
export const flags = text => RULES.filter(([rx]) => rx.test(text)).map(([, m]) => m);
