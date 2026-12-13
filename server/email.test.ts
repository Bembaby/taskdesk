import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandOf, internalAddress, isAutomatic, senderVerified, serversFor, splitMail, toEmail, withRest, isAddress } from './email.ts';
import { simpleParser } from 'mailparser';

const headers = (h: Record<string, string>) => ({ headers: new Map(Object.entries(h)) }) as never;

test('a sender counts only when the provider confirmed the From domain', () => {
  const from = 'ada@example.com';
  const G = ['google.com'];
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.i=@example.com header.s=s1; spf=pass smtp.mailfrom=ada@example.com; dmarc=pass (p=NONE) header.from=example.com'], from, G), true);
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.d=example.com'], from, G), true);
  assert.equal(senderVerified(['mx.google.com; spf=pass smtp.mailfrom=bounce@mail.example.com'], from, G), true, 'a subdomain of the From domain');
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.d=evil.test; spf=pass smtp.mailfrom=x@evil.test; dmarc=fail header.from=example.com'], from, G), false, 'signed, but by another domain');
  assert.equal(senderVerified(['mx.google.com; dkim=none; spf=softfail smtp.mailfrom=example.com; dmarc=fail header.from=example.com'], from, G), false);
  assert.equal(senderVerified(['mx.google.com; dmarc=pass header.from=evil.test'], from, G), false);
  assert.equal(senderVerified([], from, G), false, 'no header: not confirmed');
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.d=notexample.com'], from, G), false, 'a domain that only ends the same');
  assert.equal(senderVerified(['mx.evil.test; dmarc=pass header.from=example.com'], from, G), false, 'a header the provider did not add');
  assert.equal(senderVerified(['mx.evil.test; dmarc=pass header.from=example.com', 'mx.google.com; dmarc=fail header.from=example.com'], from, G), false, 'a forged header on top');
  assert.equal(senderVerified(['mx.evil.test; dmarc=pass header.from=example.com', 'mx.google.com; dmarc=pass header.from=example.com'], from, G), true, 'the provider\'s own header further down');
  assert.equal(senderVerified(['mx.google.com; spf=fail (example.com: smtp.mailfrom=ada@example.com) smtp.mailfrom=evil.test; dkim=pass (smtp.mailfrom=example.com) header.d=evil.test'], from, G), false, 'text in comments does not count');
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.d=evil.test; dmarc=pass header.from=evil.test; spf=none header.from=example.com'], from, G), false, 'a property of another clause does not count');
  assert.equal(senderVerified(['mx.google.com; dmarc=pass'], from, G), false, 'dmarc without the domain');
  assert.equal(senderVerified(['mx.google.com; dkim=pass header.d=com'], from, G), false, 'a top-level domain alone');
  assert.equal(senderVerified(['mx.google.com; dmarc=pass header.from=example.com'], from, []), false, 'no trusted provider');
  
  // forged pass below the provider's own fail
  assert.equal(senderVerified([
    'mx.google.com; dkim=none; spf=fail smtp.mailfrom=example.com; dmarc=fail header.from=example.com', 
    'mx.google.com; dmarc=pass header.from=example.com'
  ], from, G), false, `a forged pass below the provider's own fail`);

  // forged pass under another of the provider's names
  assert.equal(senderVerified([
    'mx.google.com; dkim=none', 
    'google.com; dkim=pass header.d=example.com'
  ], from, G), false, `a forged pass under another of the provider's names`);
  
  // edge case, but keeps forwarded and relayed emails to work even if fail below the top is found
  assert.equal(senderVerified([
    'mx.google.com; dmarc=pass header.from=example.com', 
    'mx.google.com; dmarc=fail header.from=example.com'
  ], from, G), true, `the provider's own pass on top`);
});

test('a forged Authentication-Results header in a parsed mail does not confirm the sender', async () => {
  const raw = [
    'Authentication-Results: mx.google.com; dkim=none; spf=fail smtp.mailfrom=example.com; dmarc=fail (p=NONE) header.from=example.com',
    'Received: from mail.attacker.test by mx.google.com',
    'Authentication-Results: mx.google.com; dmarc=pass header.from=example.com', // forged entry
    'From: Ada <ada@example.com>',
    'To: agent@example.com',
    'Subject: hi',
    '',
    'hello',
  ].join('\r\n');

  const mail = await simpleParser(Buffer.from(raw));

  // As allowed() in email.ts reads them: mailparser keeps the headers' order, top first.
  const results = ([] as unknown[]).concat(mail.headers.get('authentication-results') ?? []).filter((x): x is string => typeof x === 'string');
  assert.equal(results.length, 2);
  assert.match(results[0], /dmarc=fail/);
  assert.equal(senderVerified(results, 'ada@example.com', ['google.com']), false);
});

test('mail servers on internal networks are refused', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.5', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert.equal(internalAddress(ip), true, ip);
  for (const ip of ['203.0.113.7', '198.51.100.20', '2a00:1450::1']) assert.equal(internalAddress(ip), false, ip);
});

const SENT = 'Shall I book the room for Friday?\n\n1. Yes\n2. No\n\nAnswer with the number.';

test('a quote of the agent\'s own mail is left out, wrapped or not', () => {
  const reply = 'Yes, do it.\n\nOn Mon, 7 Dec 2026 at 22:01, Taskdesk <agent@example.com> wrote:\n> Shall I book the room for\n> Friday?\n>\n> 1. Yes\n> 2. No\n>\n> Answer with the number.\n';
  assert.deepEqual(splitMail(reply, [SENT]), { text: 'Yes, do it.', own: 'Yes, do it.', rest: '' });
  assert.deepEqual(splitMail('2\n\nOn Mon, 7 Dec 2026 at 22:01, Taskdesk Agent\n<agent@example.com> wrote:\n> Shall I book the room for Friday? 1. Yes 2. No Answer with the number.', [SENT]), { text: '2', own: '2', rest: '' });
  assert.equal(splitMail('Ja\n\nAm 07.12.2026 um 22:01 schrieb Taskdesk <agent@example.com>:\n> Frage', ['Frage']).rest, '');
  // With older mails quoted inside the agent's: all of it goes.
  assert.equal(splitMail('OK\n\nOn Tue, Taskdesk wrote:\n> Frage\n>\n> On Mon, Ada wrote:\n>> Kannst du das buchen?\n', ['Frage']).rest, '');
  // Not the agent's mail, or not quoted exactly: kept, marked.
  assert.equal(splitMail(reply, []).rest, 'On Mon, 7 Dec 2026 at 22:01, Taskdesk <agent@example.com> wrote:\n> Shall I book the room for\n> Friday?\n>\n> 1. Yes\n> 2. No\n>\n> Answer with the number.');
  assert.match(splitMail('Yes\n\nOn Mon, Taskdesk wrote:\n> Shall I book the room for Saturday?', [SENT]).rest, /Saturday/);
  assert.match(splitMail('Top\n\n-----Original Message-----\nFrom: x\nSubject: y\n\nOther text', ['Something else']).rest, /Other text/);
  assert.equal(splitMail('Top\n\n-----Original Message-----\nFrom: Taskdesk\nSent: Monday\nTo: Ada\nSubject: Re: Room\n\nFrage', ['Frage']).rest, '');
});

test('nothing the person wrote is lost: it comes as text or in the marked rest', () => {
  // #1953 and #1955: a P.S. below the sign-off and the name (thanks to samuelmbabhazi for the cases).
  for (const [mail, ps] of [
    ['Can you move the review to next week?\n\nThanks!\nSam\n\nP.S. Friday works, Thursday does not.', 'P.S. Friday works, Thursday does not.'],
    ['Kannst du den Termin verschieben?\n\nViele Grüße\nJan\n\nPS: Freitag geht, Donnerstag nicht.', 'PS: Freitag geht, Donnerstag nicht.'],
    ['Please send me the report.\n\nBest,\nAnna\nPS use the March numbers', 'PS use the March numbers'],
    ['Book it.\n\nCheers,\nAda\n\nP.S. Window seat.\nP.P.S. And a coffee.', 'P.P.S. And a coffee.'],
    ['Book it.\n\nBest,\nAda\n\np.s. aisle is fine too', 'p.s. aisle is fine too'],
    ['Run this and tell me the result:\n\nBest,\nAda\nps aux | grep node', 'ps aux | grep node'],
  ]) {
    const got = splitMail(mail);
    assert.ok(got.text.includes(ps) && got.own.includes(ps), mail);
    assert.equal(got.rest, '', mail);
  }
  // A P.S. after the "-- " signature: in the rest.
  assert.deepEqual(splitMail('Thanks\n-- \nAda Lovelace\nAnalytical Engines\n\nP.S. Friday.'), { text: 'Thanks', own: 'Thanks', rest: '-- \nAda Lovelace\nAnalytical Engines\n\nP.S. Friday.' });
  // A forward from Outlook: the person's note and the whole forwarded mail.
  const fwd = splitMail('Can you pay this?\n\n________________________________\nFrom: Bob <bob@example.com>\nSent: Monday, 7 December 2026 10:00\nTo: Ada\nSubject: Invoice 42\n\nPlease pay 120 EUR by Friday.');
  assert.equal(fwd.text, 'Can you pay this?');
  assert.match(fwd.rest, /^_{10,}\nFrom: Bob[\s\S]*Please pay 120 EUR by Friday\.$/);
  // A forward with no note of its own still reaches the agent.
  const only = splitMail('---------- Forwarded message ---------\nFrom: Bob <bob@example.com>\nSubject: Invoice\n\nPlease pay.');
  assert.equal(only.text, '');
  assert.match(withRest(only.text, only.rest), /Please pay\./);
  // An inline reply: the answers between the agent's questions, with the questions kept as context.
  const inline = splitMail('On Mon, 7 Dec 2026 at 22:01, Taskdesk <agent@example.com> wrote:\n> Which day?\nFriday\n> Which time?\n10am\n', ['Which day? Which time?']);
  assert.equal(inline.text, 'On Mon, 7 Dec 2026 at 22:01, Taskdesk <agent@example.com> wrote:\n> Which day?\nFriday\n> Which time?\n10am');
  assert.equal(inline.own, 'Friday\n10am');
  assert.equal(inline.rest, '');
  // A "Nachtrag:" below the quote.
  const later = splitMail('Ja, mach.\n\nAm 07.12.2026 um 22:01 schrieb Taskdesk <agent@example.com>:\n> Soll ich buchen?\n\nNachtrag: bitte mit Frühstück.');
  assert.equal(later.own, 'Ja, mach.\n\nNachtrag: bitte mit Frühstück.');
  assert.match(later.text, /Soll ich buchen\?[\s\S]*Nachtrag: bitte mit Frühstück\.$/);
  // Sign-offs and names stay with the text; the mail app's line goes to the rest.
  assert.equal(splitMail('What is 17 times 23?\n\nMit freundlichen Grüßen\nAda Lovelace').text, 'What is 17 times 23?\n\nMit freundlichen Grüßen\nAda Lovelace');
  assert.deepEqual(splitMail('Go ahead.\n\nSent from my iPhone'), { text: 'Go ahead.', own: 'Go ahead.', rest: 'Sent from my iPhone' });
  assert.equal(splitMail('Line one\n> quoted\nLine two').own, 'Line one\nLine two');
  assert.equal(splitMail('Line one\n> quoted\nLine two').text, 'Line one\n> quoted\nLine two');
});

test('the rest is one marked block after the text, capped', () => {
  assert.equal(withRest('Hi', ''), 'Hi');
  const m = withRest('Hi', '-- \nAda');
  assert.match(m, /^Hi\n\n\[The rest of the mail[^\]]*\]\n-- \nAda\n\[End of the rest of the mail\]$/);
  const long = withRest('Hi', 'x'.repeat(20_000));
  assert.ok(long.length < 8_300);
  assert.match(long, /12000 more characters/);
});

test('commands read the person\'s own words only', () => {
  assert.equal(commandOf('stop'), '/stop');
  assert.equal(commandOf('Stop\n\nThanks\nAda'), '/stop');
  assert.equal(commandOf(splitMail('new\n\nSent from my iPhone').own), '/new');
  assert.equal(commandOf(splitMail('stop\n\nOn Mon, Taskdesk wrote:\n> Working on it').own), '/stop');
  assert.equal(commandOf('stop\nPlease look at the invoice from Bob'), null);
  assert.equal(commandOf('Please stop'), null);
  assert.equal(commandOf(''), null);
});

test('auto-replies, lists and bounces are never answered', () => {
  assert.equal(isAutomatic(headers({ 'auto-submitted': 'auto-replied' }), 'ada@example.com'), true);
  assert.equal(isAutomatic(headers({ 'auto-submitted': 'no' }), 'ada@example.com'), false);
  assert.equal(isAutomatic(headers({ precedence: 'bulk' }), 'ada@example.com'), true);
  assert.equal(isAutomatic(headers({ 'list-id': '<x.example.com>' }), 'ada@example.com'), true);
  assert.equal(isAutomatic(headers({}), 'MAILER-DAEMON@example.com'), true);
  assert.equal(isAutomatic(headers({}), 'noreply@example.com'), true);
  assert.equal(isAutomatic(headers({}), 'ada@example.com'), false);
});

test('servers of the common providers; Outlook says why it cannot', () => {
  assert.deepEqual(serversFor('agent@gmail.com'), { imap: { host: 'imap.gmail.com', port: 993, secure: true }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true }, authserv: ['google.com'] }); // private-scan: allow made-up address at a public provider domain
  assert.equal(serversFor('agent@icloud.com').smtp.port, 587); // private-scan: allow made-up address at a public provider domain
  assert.equal(serversFor('a@gmx.de').imap.host, 'imap.gmx.net'); // private-scan: allow made-up address at a public provider domain
  assert.throws(() => serversFor('a@outlook.com'), /no longer allow app passwords/); // private-scan: allow made-up address at a public provider domain
  assert.throws(() => serversFor('a@example.org'), /does not know the mail servers of example.org/);
  assert.deepEqual(serversFor('a@example.org', { imapHost: 'imap.example.org', smtpHost: 'smtp.example.org', smtpPort: 587 }), {
    imap: { host: 'imap.example.org', port: 993, secure: true },
    smtp: { host: 'smtp.example.org', port: 587, secure: false },
    authserv: ['example.org'],
  });
  assert.throws(() => serversFor('a@example.org', { imapHost: 'bad host!', smtpHost: 'x' }), /does not know/);
  // A Google Workspace domain on Gmail's servers: Google's own headers count, not gmail.com's.
  assert.deepEqual(serversFor('a@example.org', { imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' }).authserv, ['google.com']);
  assert.deepEqual(serversFor('a@example.org', { imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com', authserv: 'example.net' }).authserv, ['example.net']);
  assert.deepEqual(serversFor('a@example.org', { imapHost: 'mail.example.org:143', smtpHost: 'mail.example.org:587' }), {
    imap: { host: 'mail.example.org', port: 143, secure: false },
    smtp: { host: 'mail.example.org', port: 587, secure: false },
    authserv: ['example.org'],
  });
});

test('addresses and mail text', () => {
  assert.equal(isAddress('ada@example.com'), true);
  assert.equal(isAddress('ada at example'), false);
  assert.equal(isAddress('"a"@example.com'), false);
  assert.equal(toEmail('See [the PR](https://example.com/1) and ![x](https://example.com/a.png)\n\n\n\nok'), 'See the PR (https://example.com/1) and https://example.com/a.png\n\nok');
});
