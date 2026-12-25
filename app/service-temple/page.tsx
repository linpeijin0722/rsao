import Link from 'next/link';
import type {ReactNode} from 'react';
import styles from './temple.module.css';

export const metadata={
 title:'老師服務宮廟・台北子龍廟｜林阿嫂',
 description:'林阿嫂在台北子龍廟擔任志工。整理老師線上諮詢與廟方現場問事、法會、安燈及進香的詢問窗口，幫您找到合適的服務。',
};
const templeLine='https://line.me/R/ti/p/@pts7406r';

function Icon({kind,className}:{kind:'lotus'|'arrow'|'external'|'calendar'|'lamp'|'temple'|'path'|'chat';className?:string}){
 let shape:ReactNode;
 switch(kind){
 case 'lotus':shape=<><path d="M12 19c-5-1-8-4-8-8 4 0 7 2 8 8Z"/><path d="M12 19c5-1 8-4 8-8-4 0-7 2-8 8Z"/><path d="M12 18c-4-5-3-9 0-13 3 4 4 8 0 13Z"/><path d="M5 20h14"/></>;break;
 case 'arrow':shape=<><path d="M5 12h14M13 6l6 6-6 6"/></>;break;
 case 'external':shape=<><path d="M14 4h6v6M20 4l-9 9"/><path d="M10 5H5v14h14v-5"/></>;break;
 case 'calendar':shape=<><rect x="4" y="6" width="16" height="15" rx="3"/><path d="M8 3v6M16 3v6M4 11h16M8 15h3M8 18h6"/></>;break;
 case 'lamp':shape=<><path d="M12 3c-3 3-5 5-5 8a5 5 0 0 0 10 0c0-3-2-5-5-8Z"/><path d="M12 11v5M7 20h10M5 23h14"/></>;break;
 case 'temple':shape=<><path d="m3 10 9-6 9 6M2 11h20M5 11v9M10 11v9M14 11v9M19 11v9M3 21h18M12 2v2"/></>;break;
 case 'path':shape=<><path d="M6 21V5m0-2v2m0 0h12l-3 4 3 4H6"/><path d="M11 18c4 0 7 1 7 3"/></>;break;
 default:shape=<><path d="M20 11c0 4-3 7-8 7H8l-5 3 1-6a7 7 0 0 1-1-4c0-4 4-7 9-7s8 3 8 7Z"/><path d="M7 10h9M7 13h6"/></>;
 }
 return <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shape}</svg>;
}

/** A symbolic line illustration; not a photograph of the actual temple. */
function TempleDrawing(){return <svg className={styles.templeDrawing} viewBox="0 0 420 290" fill="none" aria-hidden="true">
 <circle cx="245" cy="116" r="100" fill="#eddfc9"/>
 <circle cx="245" cy="116" r="75" stroke="#ddc6a8" strokeDasharray="2 8"/>
 <g stroke="#97734d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
  <path d="M49 241h328M76 251h269" stroke="#c5ad8e"/>
  <path d="M109 153c38-5 70-21 101-46 31 25 63 41 101 46M94 151c9 11 17 13 31 13h170c14 0 22-2 31-13"/>
  <path d="M121 164v76M300 164v76M146 169v69M275 169v69M166 197h88v43M190 198v42M231 198v42"/>
  <path d="M129 185h162M123 240h177M135 228h13M273 228h15M194 175h33"/>
  <path d="M159 107c20-4 37-15 51-29 14 14 31 25 51 29M149 103c5 10 12 14 22 14h78c10 0 17-4 22-14M175 117v18M245 117v18M210 78V65"/>
  <path d="M84 177v60M73 185h22M73 205h22M325 177v60M314 185h22M314 205h22" stroke="#b49775"/>
 </g>
 <g fill="#a66d58"><rect x="152" y="173" width="14" height="22" rx="7"/><rect x="255" y="173" width="14" height="22" rx="7"/></g>
 <g stroke="#a66d58" strokeWidth="1.5"><path d="M159 164v9M159 195v8M262 164v9M262 195v8"/></g>
 <g stroke="#b6a083" strokeWidth="1.5" strokeLinecap="round"><path d="M42 215c-10-16 3-23 2-34M45 233c-3-22 20-26 13-48M359 232c-8-15 10-20 6-33M351 212c-8-13 3-18 1-29"/><path d="M60 102h38M68 94h14M321 80h41M342 72h13"/></g>
 <path d="M206 46c2-4 4-4 6 0M214 48c2-3 4-3 6 0" stroke="#b6a083" strokeWidth="1.5" strokeLinecap="round"/>
 </svg>}

const services=[
 {icon:'calendar' as const,title:'現場問事',detail:'問事開放時間、現場預約方式',note:'想知道哪天開放、怎麼預約，請先向廟方確認。'},
 {icon:'temple' as const,title:'法會與祭改',detail:'普渡、超度嬰靈等法會',note:'活動日期、報名方式與相關準備，請洽廟方小編。'},
 {icon:'lamp' as const,title:'安燈服務',detail:'安燈辦理方式與相關資訊',note:'需要安燈或了解辦理方式，請直接詢問廟方。'},
 {icon:'path' as const,title:'進香安排',detail:'進香活動、跟老師進香',note:'行程、報名與同行安排，請依廟方公告及回覆為準。'},
];

function LineLogo(){return <svg viewBox="0 0 40 40" className={styles.lineLogo} aria-hidden="true"><path fill="white" d="M34.4 18.3c0-7.2-6.5-13-14.4-13S5.6 11.1 5.6 18.3c0 6.5 5.2 11.9 12.3 12.8.5.1 1.2.3 1.4.7.2.3.1.9.1 1.3l-.2 1.2c-.1.4-.3 1.5 1.3.8 1.5-.6 8.3-4.9 11.3-8.5 1.9-2.4 2.6-5.2 2.6-8.3Z"/><text x="20" y="21.9" textAnchor="middle" fill="#008738" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="9.4" letterSpacing="-.35">LINE</text></svg>}

export default function ServiceTemple(){return <main className={styles.page}>
 <div className={styles.topBar}>
  <Link href="/" className={styles.brand} aria-label="林阿嫂線上諮詢首頁"><span className={styles.brandSeal}><Icon kind="lotus"/></span><span>林阿嫂<small>線上諮詢・服務資訊</small></span></Link>
  <Link href="/" className={styles.backLink}>返回預約 <Icon kind="arrow"/></Link>
 </div>

 <div className={styles.container}>
  <section className={styles.hero} aria-labelledby="temple-title">
   <div className={styles.heroText}>
    <p className={styles.eyebrow}><span/>老師服務宮廟</p>
    <h1 id="temple-title">台北子龍廟</h1>
    <p className={styles.heroLead}>林阿嫂在此僅以<br className={styles.mobileBreak}/><strong>志工身分</strong>服務。</p>
   </div>
   <div className={styles.heroArt}><TempleDrawing/></div>
  </section>

  <aside className={styles.independence} aria-labelledby="independence-title">
   <p className={styles.noticeLabel}>關於老師與廟方的關係</p>
   <h2 id="independence-title">老師的諮詢服務與廟方<br className={styles.mobileBreak}/><strong>完全分開、獨立運作</strong></h2>
   <p className={styles.noticeDetail}>老師只是志工身分，兩者沒有合併或共用任何諮詢資源。</p>
  </aside>

  <section className={styles.servicesSection} aria-labelledby="services-title">
   <div className={styles.sectionHeading}><span className={styles.sectionIcon}><Icon kind="temple"/></span><div><p className={styles.sectionEyebrow}>廟方服務</p><h2 id="services-title">子龍廟服務，歡迎洽詢廟方小編</h2></div></div>
   <p className={styles.sectionDescription}>開放時間、報名與現場安排，請直接向子龍廟客服詢問。</p>
   <div className={styles.services}>{services.map(service=><article key={service.title} className={styles.service}><span className={styles.serviceIcon}><Icon kind={service.icon}/></span><div><h3>{service.title}</h3><p className={styles.serviceDetail}>{service.detail}</p><p className={styles.serviceNote}>{service.note}</p></div></article>)}</div>
   <div className={styles.contactArea}>
    <a href={templeLine} className={styles.lineAction} target="_blank" rel="noopener noreferrer"><LineLogo/><span>點此前往子龍廟客服</span><Icon kind="external"/></a>
    <p className={styles.contactNote}>開啟 LINE，加入台北子龍廟客服</p>
   </div>
   <p className={styles.latestNote}>各項服務的時間與辦理方式，以廟方最新公告為準。</p>
  </section>


  <div className={styles.bottomBar}>林阿嫂<span>／</span>老師服務宮廟</div>
 </div>
</main>}
