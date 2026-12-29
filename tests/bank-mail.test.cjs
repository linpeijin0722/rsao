const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/invoice-loader.cjs');
const {parsePostalBankMail,accountMatchesMask}=load('lib/postal-bank-mail.ts');
const context={sourceKey:'test:1',receiverAccount:'24411234594631',mailboxUser:'sample@yahoo.com',now:Date.parse('2026-12-29T09:00:00Z')};
const body='轉入帳號：2441*****94631\n轉入金額：1,200元\n轉入時間：115/12/29\n16:21\n交易摘要：跨行轉入\n轉出帳號：002888*****08499\n轉出行庫：台新銀行';
function email(changes={}){return Buffer.from([
 'Received: from 127.0.0.1 by test.mail.yahoo.com with HTTP; Tue, 29 Dec 2026 08:21:23 +0000',
 changes.auth||'Authentication-Results: mta.yahoo.com; dkim=pass header.i=@mail.post.gov.tw; spf=pass smtp.mailfrom=mail.post.gov.tw; dmarc=pass(p=QUARANTINE) header.from=mail.post.gov.tw;',
 ...(changes.extra||[]),`From: ${changes.from||'bsnsnotify@mail.post.gov.tw'}`,'To: sample@yahoo.com',
 'Subject: 中華郵政「網路郵局系統」服務通知-存簿儲金入帳通知(No.123456)',
 'Message-ID: <sample@m1.bsns.post.gov.tw>','Date: Tue, 29 Dec 2026 16:21:22 +0800','MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',Buffer.from(changes.body||body).toString('base64')].join('\r\n'))}
test('郵局通知解析金額、ROC時間、保留末五碼前導零',async()=>{const r=await parsePostalBankMail(email(),context);assert.equal(r.verified,true,r.reason);assert.equal(r.amount,1200);assert.equal(r.sender_last5,'08499');assert.equal(r.bank_received_at,'2026-12-29T08:21:00.000Z')});
test('只接受符合完整帳號位置的遮罩',()=>{assert.ok(accountMatchesMask(context.receiverAccount,'2441*****94631'));assert.equal(accountMatchesMask('24411234594632','2441*****94631'),false)});
test('偽冒寄件者、失敗或插入的驗證標頭不能自動核帳',async()=>{for(const changes of [{from:'fake@example.com'},{auth:'Authentication-Results: mta.yahoo.com; dkim=fail; spf=fail; dmarc=fail'},{extra:['Authentication-Results: mta.yahoo.com; dkim=pass']},{auth:'Authentication-Results: attacker.example; dkim=pass'}]){const r=await parsePostalBankMail(email(changes),context);assert.equal(r.verified,false)}});
test('錯誤帳號、重複欄位、不存在日期、未來日期及過大信件保留人工',async()=>{
 for(const changes of [{body:body.replace('94631','94632')},{body:body+'\n轉入金額：1元'},{body:body.replace('115/12/29','115/02/30')},{body:body.replace('115/12/29','116/12/29')}])assert.equal((await parsePostalBankMail(email(changes),context)).verified,false);
 assert.equal((await parsePostalBankMail(Buffer.alloc(262145),context)).verified,false);
});
test('不同收件人不能核帳',async()=>assert.equal((await parsePostalBankMail(email(),{...context,mailboxUser:'other@yahoo.com'})).verified,false));
test('HTML註解中的重複帳號不會被解析',async()=>{const raw=email().toString().replace('text/plain','text/html').split('\r\n\r\n')[0]+'\r\n\r\n'+Buffer.from('<!-- 轉入帳號：2441*****94631 -->'+body.split('\n').map(x=>`<p>${x}</p>`).join('')).toString('base64');assert.equal((await parsePostalBankMail(Buffer.from(raw),context)).verified,true)});
