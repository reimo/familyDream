import type { TxnCategory } from '@familydream/schemas';

/**
 * Keyword rules for auto-categorizing imported bank transactions.
 * First match wins, so more specific rules come first. Patterns run against the lower-cased description.
 */
const RULES: { category: TxnCategory; pattern: RegExp; incomeOnly?: boolean }[] = [
  { category: 'Income', incomeOnly: true, pattern: /\b(payroll|salary|direct dep(osit)?|paycheck|wages|interest (paid|earned|payment)|dividend|deposit|tax refund|irs treas|venmo cashout)\b/ },
  { category: 'Debt Payment', pattern: /\b(credit card payment|card payment|payment thank you|autopay|auto pay|loan payment|student loan|navient|sallie mae|nelnet|auto loan|car payment|amex epayment|chase card|discover payment)\b/ },
  { category: 'Savings', pattern: /\b(savings|vanguard|fidelity|schwab|betterment|wealthfront|acorns|robinhood|401k|ira contribution)\b/ },
  { category: 'Housing', pattern: /\b(rent|mortgage|hoa|homeowners? assoc|property tax|landlord|apartments?|realty|property management)\b/ },
  { category: 'Utilities', pattern: /\b(electric|power|light co|energy|pg ?& ?e|con ?ed|duke energy|water|sewer|gas co|natural gas|utility|utilities|comcast|xfinity|verizon|at ?& ?t|t mobile|tmobile|sprint|spectrum|internet|fiber|broadband|cable|phone plan|wireless|trash|waste)\b/ },
  { category: 'Groceries', pattern: /\b(whole foods|wholefds|safeway|kroger|trader joe'?s?|aldi|publix|wegmans|heb|h e b|albertsons|food lion|giant|stop ?& ?shop|sprouts|costco|sam'?s club|grocery|groceries|supermarket|market basket|fresh market|food ?4 ?less|winco|meijer|instacart)\b/ },
  { category: 'Dining', pattern: /\b(restaurant|cafe|coffee|starbucks|dunkin|doordash|door dash|grubhub|uber ?eats|postmates|mcdonald'?s|chipotle|subway|taco|pizza|burger|sushi|diner|grill|bistro|bakery|panera|chick ?fil ?a|wendy'?s|kfc|domino'?s|bar & grill|brewery|kitchen)\b/ },
  { category: 'Transport', pattern: /\b(uber|lyft|shell|chevron|exxon|mobil|bp|texaco|sunoco|valero|citgo|arco|marathon|speedway|wawa|gas station|fuel|gasoline|parking|toll|e ?z ?pass|fastrak|transit|metro|mta|bart|amtrak|car wash|jiffy lube|auto repair|car service|dmv)\b/ },
  { category: 'Health', pattern: /\b(pharmacy|cvs|walgreens|rite aid|doctor|dental|dentist|clinic|hospital|medical|optometr|vision|urgent care|labcorp|quest diagnostics|health|copay|therapy|gym|fitness|planet fitness)\b/ },
  { category: 'Kids', pattern: /\b(daycare|day care|childcare|child care|preschool|school|tuition|tutor|babysit|nanny|summer camp|camp|toys? r us|kids|children'?s|youth|little league|soccer|ballet|lego)\b/ },
  { category: 'Entertainment', pattern: /\b(netflix|hulu|disney ?plus|spotify|apple music|youtube|hbo|max\.com|paramount|peacock|steam|playstation|xbox|nintendo|cinema|movie|theater|theatre|amc|regal|concert|ticketmaster|stubhub|streaming|bowling|museum|zoo)\b/ },
  { category: 'Shopping', pattern: /\b(amazon|amzn|target|walmart|wal mart|best buy|ebay|etsy|home depot|lowe'?s|ikea|macy'?s|kohl'?s|tj ?maxx|marshalls|ross|nordstrom|old navy|gap|apple store|shein|wayfair|bed bath)\b/ },
];

const clean = (description: string) => description.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

const TRANSFER = /\b(transfer(red)? (to|from)|(online|internal|funds|account|bank|mobile) (transfer|xfer)|xfer|tfr|(to|from) (savings|checking))\b/;
/** paying another person is not a move between your own accounts, whatever the bank calls it */
const TO_A_PERSON = /\b(zelle|venmo|cash ?app|paypal|western union|wise|wire)\b/;
const EARNINGS = /\b(payroll|salary|direct dep(osit)?|paycheck|wages|interest (paid|earned|payment)|dividend|refund|irs treas)\b/;
const CARD_PAYMENT_RECEIVED = /\b(payment|thank you|autopay|auto pay)\b/;

export const looksLikeTransfer = (description: string) => TRANSFER.test(clean(description)) && !TO_A_PERSON.test(clean(description));
export const looksLikeEarnings = (description: string) => EARNINGS.test(clean(description));

/** Pick a category from the description; falls back to Income for money in and Other for money out. */
export function categorize(description: string, amountCents: number, accountType?: string): TxnCategory {
  const d = clean(description);
  if (looksLikeTransfer(description) && !EARNINGS.test(d)) return 'Transfer';
  // a card's own statement lists the payment you made from checking as money in
  if (accountType === 'CREDIT_CARD' && amountCents > 0 && CARD_PAYMENT_RECEIVED.test(d)) return 'Transfer';
  for (const r of RULES) {
    if (r.incomeOnly && amountCents <= 0) continue;
    if (r.pattern.test(d)) return r.category;
  }
  return amountCents > 0 ? 'Income' : 'Other';
}
