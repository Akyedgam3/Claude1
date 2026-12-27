// بوت ماسنجر مع Claude وفيسبوك وهميين:
// cd panel && npx wrangler dev --port 8789 --persist-to /tmp/mb --var ANTHROPIC_API:http://127.0.0.1:8796 --var GRAPH_API:http://127.0.0.1:8797
// بعدين: npx tsx panel/test/messenger.mts   (السكربت بيشغّل الخدمتين الوهميتين)
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };

// Claude وهمي: بيرجّع جواب حسب آخر رسالة، و«بدي اشتري» = تحويل
const claudeReqs: any[] = [];
const claude = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const b = JSON.parse(raw || '{}');
    claudeReqs.push({ url: req.url, key: req.headers['x-api-key'] ?? req.headers['authorization'], beta: req.headers['anthropic-beta'], body: b });
    const last = String(b.messages?.at(-1)?.content ?? '');
    const text = /اشتري/.test(last) ? 'تكرم، هلق بيرد عليك حدا من الفريق 🌷 <handoff/>' : `أهلين! وزن برنامج محاسبة بيشتغل بدون نت. (${b.messages.length})`;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }));
  });
});
// فيسبوك وهمي: بيسجّل الرسائل الطالعة
const sent: { psid: string; text?: string; action?: string; token: string }[] = [];
let mid = 0;
const graph = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const u = new URL(req.url ?? '/', 'http://x');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (u.pathname.endsWith('/me/messages')) {
      const b = JSON.parse(raw);
      sent.push({ psid: b.recipient.id, text: b.message?.text, action: b.sender_action, token: u.searchParams.get('access_token') ?? '' });
      return res.end(JSON.stringify(b.message ? { recipient_id: b.recipient.id, message_id: `m_bot_${++mid}` } : { recipient_id: b.recipient.id }));
    }
    res.end(JSON.stringify({ first_name: 'أبو', last_name: 'سامر' }));
  });
});
await new Promise<void>((r) => claude.listen(8796, '127.0.0.1', r));
await new Promise<void>((r) => graph.listen(8797, '127.0.0.1', r));

const SECRET = 'app-secret-123';
const hook = (body: unknown, secret = SECRET) => {
  const raw = JSON.stringify(body);
  return fetch(`${BASE}/api/messenger/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') }, body: raw });
};
const msg = (psid: string, text: string, m: string) => ({ object: 'page', entry: [{ id: 'PAGE', time: Date.now(), messaging: [{ sender: { id: psid }, recipient: { id: 'PAGE' }, timestamp: Date.now(), message: { mid: m, text } }] }] });
const echo = (psid: string, text: string, m: string) => ({ object: 'page', entry: [{ id: 'PAGE', time: Date.now(), messaging: [{ sender: { id: 'PAGE' }, recipient: { id: psid }, timestamp: Date.now(), message: { mid: m, text, is_echo: true } }] }] });
const wait = async (f: () => boolean, ms = 8000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 100)); return f(); };

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext()).newPage();
p.on('dialog', (d) => d.accept());
const admin = (path: string, body?: unknown) => p.evaluate(async ([u, bd]) => { const r = await fetch(u as string, bd ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify(bd) } : {}); return { status: r.status, j: await r.json() }; }, [path, body] as const) as Promise<{ status: number; j: any }>;
try {
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();

  check((await hook(msg('1234567890', 'مرحبا', 'm1'))).status === 403, 'webhook refused before setup');
  let r = await admin('/api/settings/messenger', { enabled: true, pageToken: 'EAAPAGE' });
  check(r.status === 400, 'cannot enable without all keys');

  // الإعدادات من الواجهة (العملية حساسة: بتطلب كلمة السر)
  await p.getByRole('button', { name: 'بوت ماسنجر' }).click();
  await p.locator('#botf input[name=pageToken]').fill('EAAPAGE');
  await p.locator('#botf input[name=appSecret]').fill(SECRET);
  await p.locator('#botf input[name=anthropicKey]').fill('sk-ant-test');
  await p.locator('#botf textarea[name=notes]').fill('عرض: شهر ببلاش مع السنوي');
  await p.locator('#botf input[name=enabled]').check();
  await p.locator('#botf button.primary').click();
  const pw = p.locator('.modal input[type=password]').first();
  if (await pw.isVisible({ timeout: 1500 }).catch(() => false)) { await pw.fill('StrongPass123'); await pw.press('Enter'); }
  await p.locator('.toast', { hasText: 'انحفظ' }).first().waitFor();
  const st = (await admin('/api/messenger')).j;
  check(st.settings?.enabled && st.settings.hasKey && st.settings.hasPage && !('pageToken' in st.settings), 'settings saved, secrets not returned');
  const vt = st.settings.verifyToken;

  // تحقق فيسبوك
  let g = await fetch(`${BASE}/api/messenger/webhook?hub.mode=subscribe&hub.verify_token=${vt}&hub.challenge=CH123`);
  check(g.status === 200 && (await g.text()) === 'CH123', 'verify handshake');
  g = await fetch(`${BASE}/api/messenger/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CH123`);
  check(g.status === 403, 'wrong verify token refused');
  check((await hook(msg('1234567890', 'مرحبا', 'm1'), 'bad')).status === 403, 'bad signature refused');

  // زبون بيسأل ← البوت بيجاوب
  check((await hook(msg('1234567890', 'شو هو وزن؟', 'm1'))).status === 200, 'webhook accepted');
  check(await wait(() => sent.some((x) => x.text?.startsWith('أهلين'))), 'bot replied on Messenger');
  check(sent.some((x) => x.action === 'typing_on'), 'typing indicator sent');
  const c0 = claudeReqs[0];
  check(String(c0?.key).endsWith('sk-ant-test') && c0.body.model === 'claude-opus-5-6', 'Claude called with the key and default model');
  check(String(c0?.body.system?.[0]?.text).includes('شهر ببلاش مع السنوي') && String(c0.body.system[0].text).includes('عالواتساب') , 'system prompt has notes and the WhatsApp price rule');
  check(c0?.body.fallbacks === 'default' && String(c0.beta).includes('server-side-fallback-2026-07-01'), 'refusal fallback on');
  // نفس الرسالة مرتين (فيسبوك بيعيد) ← ما بيرد مرتين
  const n1 = claudeReqs.length;
  await hook(msg('1234567890', 'شو هو وزن؟', 'm1'));
  await new Promise((r) => setTimeout(r, 800));
  check(claudeReqs.length === n1, 'duplicate delivery ignored');
  // echo تبع البوت نفسو ما بيوقّفو
  await hook(echo('1234567890', 'أهلين!', 'm_bot_1'));
  await hook(msg('1234567890', 'بيشتغل عالآيفون؟', 'm2'));
  check(await wait(() => claudeReqs.length === n1 + 1), 'own echo does not pause the bot');
  check(claudeReqs.at(-1).body.messages.length === 3, 'history sent to Claude');

  // «بدي اشتري» ← تحويل وسكوت
  await hook(msg('1234567890', 'بدي اشتري سنوي', 'm3'));
  check(await wait(() => sent.some((x) => x.text?.includes('حدا من الفريق'))), 'handoff reply sent');
  check(!sent.some((x) => x.text?.includes('<handoff')), 'marker stripped');
  let conv = (await admin('/api/messenger')).j.convs[0];
  check(conv.handoff && conv.paused && conv.name === 'أبو سامر', 'conversation marked for the owner and paused');
  const n2 = claudeReqs.length;
  await hook(msg('1234567890', 'وين صرتو؟', 'm4'));
  await new Promise((r) => setTimeout(r, 800));
  check(claudeReqs.length === n2, 'bot silent while handed off');

  // زبون تاني: صاحب الصفحة رد بنفسو ← البوت بيسكت
  await hook(echo('9876543210', 'أهلين، أنا صاحب الصفحة', 'm_owner_1'));
  await hook(msg('9876543210', 'تمام شكراً', 'm5'));
  await new Promise((r) => setTimeout(r, 800));
  check(claudeReqs.length === n2, 'owner reply from the Page pauses the bot');

  // من اللوحة: رد ورجّع البوت
  r = await admin('/api/messenger/conv', { psid: '1234567890', action: 'reply', text: 'أهلين، السنوي جاهز' });
  check(r.status === 200 && sent.at(-1)?.text === 'أهلين، السنوي جاهز', 'reply from the panel');
  r = await admin('/api/messenger/conv', { psid: '1234567890', action: 'resume' });
  await hook(msg('1234567890', 'كيف بنزلو؟', 'm6'));
  check(await wait(() => claudeReqs.length === n2 + 1), 'bot back after resume');
  check(claudeReqs.at(-1).body.messages.some((m: any) => m.role === 'assistant' && m.content.includes('(رد من فريق وزن)')), 'owner reply is in the history');

  // تجربة من اللوحة
  r = await admin('/api/messenger/test', { msgs: [{ role: 'user', text: 'مرحبا' }] });
  check(r.status === 200 && r.j.text.startsWith('أهلين'), 'test box');
  // الواجهة
  await p.reload();
  await p.getByRole('button', { name: 'بوت ماسنجر' }).click();
  await p.locator('#bott input').fill('قديش السعر؟');
  await p.locator('#bott button.primary').click();
  await p.locator('.bot-m.bot').first().waitFor();
  check(await p.locator('.bot-conv').count() === 2, 'conversations listed');
  await p.locator('.bot-conv [data-open]').first().click();
  await p.locator('.bot-conv .bot-reply').first().waitFor();
  check(await p.locator('.bot-conv .bot-m').count() > 2, 'conversation opens');
  await p.screenshot({ path: '/tmp/claude-0/s/857421917749/scratchpad/bot-panel.png', fullPage: true });
} catch (e) {
  fails.push(String(e));
  console.log(e);
} finally {
  await b.close();
  claude.close();
  graph.close();
}
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL OK');
process.exit(fails.length ? 1 : 0);
