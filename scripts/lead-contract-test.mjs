// Lead contract test (npm run test:lead). SENDS NOTHING.
//
// Builds the Finalize step's request with the SAME function the calculator ships
// (src/lib/buildQuotePayload.js) and posts it to the LIVE OBG mail service in dry canary
// mode: the X-OBG-Canary key reroutes every recipient to OBG's canary inbox, and
// X-OBG-Dry: 1 makes the service build every email exactly as it would go out and answer
// with them (would_send) instead of sending. Brian, 2026-12-05: no canary sends.
//
// Three jobs: a front and back screen print with a file on each location, a catalog
// embroidery job with one failed upload, and a patch job (no garment, which the service
// refuses unless the builder names one).
//
// It fails on anything but a 200 with ok:true, canary:true and dry:true, on any email
// built for an address other than the canary inbox, and on a payload that names its own
// recipients or carries markup for the service to mail. Who a real lead goes to is the
// kit's job (obg-mail-api shops/localthreads.json, To Candice, Cc Ryan), so this also
// checks the payload asks for that kit and nothing else.
//
// The canary key is read from ~/.config/obg-automation/keys.env inside this process and
// never printed. Run before every merge:
//   npm run test:lead
//   MAIL_API=https://<obg-mail-api preview> npm run test:lead   (needs that preview's bypass)
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const CANARY_INBOX = 'olivebranchgrowth+canary@gmail.com';
const SHOP_ID = 'localthreads';
const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`FAIL ${msg}`); };
const stop = (msg) => { console.log(`FAIL ${msg}`); process.exit(1); };

let mod;
try {
  mod = await import(new URL('../src/lib/buildQuotePayload.js', import.meta.url));
} catch (e) {
  stop(`the calculator has no mail service payload builder (src/lib/buildQuotePayload.js): ${e.message.split('\n')[0]}`);
}
const SHOP_CONFIG = (await import(new URL('../src/config/shop.js', import.meta.url))).default;
if (!/^https:\/\/obg-mail-api\.vercel\.app\/api\/send_quote$/.test(mod.DEFAULT_QUOTE_ENDPOINT || '')) {
  stop(`the calculator does not post to the OBG mail service (DEFAULT_QUOTE_ENDPOINT is ${mod.DEFAULT_QUOTE_ENDPOINT})`);
}
if (SHOP_CONFIG.shop_id !== SHOP_ID) stop(`src/config/shop.js shop_id is ${SHOP_CONFIG.shop_id}, want ${SHOP_ID}`);
const API = (process.env.MAIL_API || new URL(mod.DEFAULT_QUOTE_ENDPOINT).origin).replace(/\/+$/, '');

const keys = {};
for (const line of readFileSync(`${homedir()}/.config/obg-automation/keys.env`, 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) keys[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}
if (!keys.OBG_CANARY_KEY) stop('OBG_CANARY_KEY missing from keys.env');

// A subject with a non-ASCII character (the catalog's middle dot) comes back RFC 2047
// encoded, exactly as it goes on the wire. Decode it to compare with the text we expect.
function decodeHeader(v) {
  return String(v || '').replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_, enc, data) => {
    if (enc.toLowerCase() === 'b') return Buffer.from(data, 'base64').toString('utf8');
    const bytes = data.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (__, h) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  });
}

async function dryPost(path, body) {
  const headers = { 'Content-Type': 'application/json', 'X-OBG-Canary': keys.OBG_CANARY_KEY, 'X-OBG-Dry': '1' };
  if (process.env.MAIL_API_BYPASS) headers['x-vercel-protection-bypass'] = process.env.MAIL_API_BYPASS;
  const r = await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { /* not json */ }
  return { status: r.status, json };
}

// 1. Prove dry mode is live before anything touches Local Threads' kit. This request has
// no name and no way to reach anyone, so every version of the service refuses it before
// building an email, and only a service that honours dry mode says dry:true in that refusal.
const pre = await dryPost('/api/send_lead', { shop_id: 'obg', project: 'dry canary preflight (local threads calculator test:lead), nothing is sent' });
if (pre.json?.dry !== true) stop(`obg-mail-api did not honour dry mode (${pre.status} ${JSON.stringify(pre.json).slice(0, 200)}). Nothing was posted for Local Threads.`);

const stamp = `OBG CONTRACT TEST localthreads-calc ${new Date().toISOString()}`;
const formData = { name: stamp, company: 'Olive Branch Growth (test, ignore)', email: CANARY_INBOX, phone: '9705550100' };
const ART = (n) => `https://firebasestorage.googleapis.com/v0/b/obg-calculator.firebasestorage.app/o/contract-test%2F${n}.png?alt=media`;
const sizes = (o) => ({ XS: 0, S: 0, M: 0, L: 0, XL: 0, '2XL': 0, '3XL': 0, ...o });

const JOBS = [
  {
    label: 'screen print, front and back, 24 tees',
    want: { shopSubject: `New Quote Request - ${stamp} (24 Gildan 5000)`, customerSubject: 'Your Gildan 5000 Project - Quick Quote + Next Steps' },
    input: {
      formData, selectedProject: 'screenPrinting', selectedGarmentType: { id: 'tshirts', name: 'T-Shirt' },
      selectedModel: 'Gildan 5000', selectedGarment: null, selectedColor: { name: 'Black', underbase: 1 },
      selectedArtwork: null, artworkDescription: '', selectedLocation: ['Front', 'Back'],
      locationColorCounts: { Front: 2, Back: 1 }, locationThreadCounts: {},
      printLocations: [
        { name: 'Front', artwork: ART('front'), description: 'contract test, ignore', colors: 2 },
        { name: 'Back', artwork: ART('back'), description: '', colors: 1 },
      ],
      selectedPatchType: null, selectedPatchSize: null, sizeBreakdown: sizes({ M: 12, L: 12 }), quantity: 24,
      pricePerItem: 10, totalPrice: 240,
    },
  },
  {
    label: 'catalog embroidery, failed upload, 12 hats',
    want: { shopSubject: `New Quote Request - ${stamp} (12 Richardson 112 · Trucker Cap)`, customerSubject: 'Your Richardson 112 · Trucker Cap Project - Quick Quote + Next Steps' },
    input: {
      formData, selectedProject: 'embroidery', selectedGarmentType: { id: 'hats', name: 'Hats' },
      selectedModel: 'Richardson 112', selectedGarment: { fromCatalog: true, title: 'Trucker Cap' },
      selectedColor: { name: 'Black/White', underbase: 1 }, selectedArtwork: null, artworkDescription: '',
      selectedLocation: ['Front'], locationColorCounts: {}, locationThreadCounts: { Front: 6000 },
      printLocations: [{ name: 'Front', artwork: 'pending:logo.ai', description: 'contract test, ignore', threads: 6000 }],
      selectedPatchType: null, selectedPatchSize: null, sizeBreakdown: null, quantity: 12,
      pricePerItem: 18.5, totalPrice: 222,
    },
  },
  {
    label: 'patches, 50 embroidered 3 inch',
    want: { shopSubject: `New Quote Request - ${stamp} (50 Embroidered Patches (3"))`, customerSubject: 'Your Embroidered Patches (3") Project - Quick Quote + Next Steps' },
    input: {
      formData, selectedProject: 'patches', selectedGarmentType: null, selectedModel: null, selectedGarment: null,
      selectedColor: null, selectedArtwork: null, artworkDescription: 'contract test, ignore', selectedLocation: [],
      locationColorCounts: {}, locationThreadCounts: {}, printLocations: [],
      selectedPatchType: 'embroidered', selectedPatchSize: '3"', sizeBreakdown: null, quantity: 50,
      pricePerItem: 3.1, totalPrice: 155,
    },
  },
];

for (const job of JOBS) {
  const payload = mod.buildQuotePayload(job.input);

  // 2. The payload asks for Local Threads' kit and names nobody but the customer.
  if (payload?.shop_id !== SHOP_ID) { fail(`${job.label}: shop_id ${payload?.shop_id}, want ${SHOP_ID}`); continue; }
  for (const k of ['to', 'cc', 'bcc', 'html', 'subject', 'fromName', 'replyTo', 'shop']) {
    if (k in payload) fail(`${job.label}: payload carries "${k}", the mail service owns that`);
  }
  if (payload.customer?.email !== formData.email) fail(`${job.label}: customer email in the payload is ${payload.customer?.email}, want the typed ${formData.email}`);
  const addresses = JSON.stringify(payload).match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
  const strangers = [...new Set(addresses)].filter((a) => a !== formData.email);
  if (strangers.length) fail(`${job.label}: payload names other addresses ${strangers.join(', ')}`);
  if (!(payload.quote?.garment_name && payload.quote?.quantity)) fail(`${job.label}: no garment_name or quantity, the service refuses that`);

  // 3. The live service builds both emails for it, and sends neither.
  const res = await dryPost('/api/send_quote', payload);
  const j = res.json || {};
  if (res.status !== 200 || j.ok !== true) { fail(`${job.label}: mail service ${res.status} ${JSON.stringify(j).slice(0, 300)}`); continue; }
  if (j.canary !== true || j.dry !== true) stop(`UNSAFE: ${job.label} answered 200 without canary:true and dry:true. Stop and check obg-mail-api.`);
  const kept = Array.isArray(j.would_send) ? j.would_send : [];
  const leak = kept.flatMap((m) => `${m.to || ''},${m.cc || ''}`.split(','))
    .map((s) => s.trim().replace(/.*</, '').replace(/>.*/, '')).filter((a) => a && a !== CANARY_INBOX);
  if (leak.length) fail(`${job.label}: LEAK, an email was built for ${leak[0]}`);
  for (const m of kept) m.subject = decodeHeader(m.subject);
  const subjects = kept.map((m) => m.subject);
  if (kept.length !== 2) fail(`${job.label}: ${kept.length} emails built, want 2 (shop + customer)`);
  if (!subjects.includes(job.want.shopSubject)) fail(`${job.label}: no shop copy "${job.want.shopSubject}" (built ${JSON.stringify(subjects)})`);
  if (!subjects.includes(job.want.customerSubject)) fail(`${job.label}: no customer copy "${job.want.customerSubject}" (built ${JSON.stringify(subjects)})`);
  console.log(`${failures.length ? '....' : 'ok  '} ${job.label}: HTTP ${res.status}, dry, ${kept.length} built, nothing sent`);
  for (const m of kept) console.log(`       would send to ${m.to}${m.cc ? ` cc ${m.cc}` : ''} reply-to ${m.reply_to} | "${m.subject}" (${m.html_chars} chars)`);
}

console.log(`\nendpoint: ${API}/api/send_quote (dry canary, nothing sent)\nstamp: ${stamp}`);
if (failures.length) { console.log(`FAIL (${failures.length})`); process.exit(1); }
console.log('PASS');
