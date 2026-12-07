// Ledgerly marketing copy in English, Tagalog and Bisaya (Cebuano).
// index.html renders it; make-text.mjs turns it into plain-text files.
window.LEDGERLY_COPY = {
  langs: [
    { id: "en", name: "English" },
    { id: "tl", name: "Tagalog" },
    { id: "ceb", name: "Bisaya" }
  ],

  // Section titles shown on the page, per language.
  labels: {
    en: { headlines: "Headlines", bio: "Short description", landing: "Website / page copy", how: "How cash-in works", features: "What it does", pricing: "Pricing", faq: "Questions", facebook: "Facebook post", short: "Reels / TikTok caption", captions: "Video captions", snapshots: "Snapshots", disclaimer: "Disclaimer" },
    tl: { headlines: "Headlines", bio: "Maikling paglalarawan", landing: "Copy para sa website / page", how: "Paano gumagana ang cash-in", features: "Ano ang kaya nito", pricing: "Presyo", faq: "Mga tanong", facebook: "Facebook post", short: "Caption sa Reels / TikTok", captions: "Captions ng video", snapshots: "Mga snapshot", disclaimer: "Paalala" },
    ceb: { headlines: "Headlines", bio: "Mubo nga paghulagway", landing: "Copy para sa website / page", how: "Unsaon pag-cash-in", features: "Unsa ang mahimo niini", pricing: "Presyo", faq: "Mga pangutana", facebook: "Facebook post", short: "Caption sa Reels / TikTok", captions: "Captions sa video", snapshots: "Mga snapshot", disclaimer: "Pahibalo" }
  },

  headlines: {
    en: [
      "Every cash-in, cash-out and load, recorded right.",
      "Put the calculator away. Ledgerly works out the fee.",
      "Your e-wallet outlet's ledger, in your pocket."
    ],
    tl: [
      "Bawat cash-in, cash-out at load, tama ang tala.",
      "Itabi na ang calculator. Ledgerly na ang magkukuwenta ng fee.",
      "Ang ledger ng e-wallet outlet mo, nasa bulsa mo na."
    ],
    ceb: [
      "Matag cash-in, cash-out ug load, sakto ang rekord.",
      "Ibutang na ang calculator. Ang Ledgerly na ang mokuwenta sa fee.",
      "Ang ledger sa imong e-wallet outlet, naa na sa imong bulsa."
    ]
  },

  bio: {
    en: "Ledgerly is the ledger for e-wallet outlets. It works out the fee, reads the receipt and balances your drawer. GCash, Maya, GoTyme and MariBank. Free for 7 days.",
    tl: "Ang Ledgerly ang ledger para sa e-wallet outlet. Kinukuwenta nito ang fee, binabasa ang resibo, at tinatally ang kaha mo. GCash, Maya, GoTyme at MariBank. Libre sa loob ng 7 araw.",
    ceb: "Ang Ledgerly mao ang ledger para sa e-wallet outlet. Mokuwenta sa fee, mobasa sa resibo, ug mo-tally sa imong kaha. GCash, Maya, GoTyme ug MariBank. Libre sulod sa 7 ka adlaw."
  },

  intro: {
    en: "Running a cash-in / cash-out counter means doing math all day: how much to send, how much fee to keep, how much cash should be in the drawer. Ledgerly does that math for you and keeps a clean record of every transaction, on the phone you already use.",
    tl: "Kapag may cash-in / cash-out ka, buong araw kang nagkukuwenta: magkano ang ise-send, magkano ang fee, magkano dapat ang laman ng kaha. Ang Ledgerly na ang gagawa ng kuwentang iyan at magtatala ng bawat transaksyon, sa cellphone na gamit mo na.",
    ceb: "Kung naa kay cash-in / cash-out, tibuok adlaw ka nag-kuwenta: pila ang i-send, pila ang fee, pila dapat ang sulod sa kaha. Ang Ledgerly na ang mohimo ana nga kuwenta ug morekord sa matag transaksyon, sa cellphone nga gigamit na nimo."
  },

  steps: {
    en: [
      "Type the cash the customer hands you and tap “fee included” or “fee on top”. Ledgerly shows exactly how much to send. (₱1,000 with the fee included: send ₱980, keep ₱20.)",
      "Tap Open GCash and send the money the way you always do.",
      "Add the receipt screenshot. Ledgerly reads the amount and reference number, checks that they match, and records the transaction."
    ],
    tl: [
      "I-type ang cash na inabot ng customer at piliin kung “kasama na ang fee” o “dagdag ang fee”. Ipapakita ng Ledgerly kung magkano eksakto ang ise-send. (₱1,000 na kasama na ang fee: mag-send ng ₱980, sa iyo ang ₱20.)",
      "I-tap ang Open GCash at mag-send gaya ng dati.",
      "I-add ang screenshot ng resibo. Babasahin ng Ledgerly ang amount at reference number, titingnan kung tugma, at itatala ang transaksyon."
    ],
    ceb: [
      "I-type ang cash nga gihatag sa customer ug pilia kung “apil na ang fee” o “dugang ang fee”. Ipakita sa Ledgerly kung pila gyud ang i-send. (₱1,000 nga apil na ang fee: i-send ang ₱980, imo ang ₱20.)",
      "I-tap ang Open GCash ug i-send sama sa naandan.",
      "I-add ang screenshot sa resibo. Basahon sa Ledgerly ang amount ug reference number, susihon kung tugma, ug i-record ang transaksyon."
    ]
  },

  features: {
    en: [
      ["Four wallets, one app", "GCash, Maya, GoTyme and MariBank, each with its own balance, QR and fees."],
      ["Your fees, your rules", "Set fee tiers for each wallet, for example ₱10 up to ₱500, ₱20 up to ₱1,000, and 2% above."],
      ["Reads receipts on your phone", "The screenshot is read on your device and never uploaded."],
      ["No double entries", "The same receipt reference can't be recorded twice."],
      ["Load sales too", "Reads the promo, amount and convenience fee from the load receipt."],
      ["Cash drawer shifts", "Open with your starting cash. When you close, see right away if you're over or short."],
      ["Reports for any date", "Earnings, cash and wallet totals. Print them or export to CSV for Excel."],
      ["Cashiers", "Invite staff with a code. They record; you control the fees and settings."],
      ["Works without signal", "Keep recording offline. It syncs when you're back online."],
      ["Installs like an app", "On Android and iPhone, straight from the browser. No app store needed."],
      ["Protected sign-in", "Password plus an authenticator code. Ledgerly never asks for your MPIN."]
    ],
    tl: [
      ["Apat na wallet, iisang app", "GCash, Maya, GoTyme at MariBank. May sariling balance, QR at fee ang bawat isa."],
      ["Ikaw ang bahala sa fee", "Mag-set ng fee kada halaga sa bawat wallet, halimbawa ₱10 hanggang ₱500, ₱20 hanggang ₱1,000, at 2% kapag lampas doon."],
      ["Binabasa ang resibo sa phone mo", "Sa mismong device mo binabasa ang screenshot. Hindi ito ina-upload."],
      ["Walang dobleng tala", "Hindi puwedeng maitala nang dalawang beses ang parehong reference number."],
      ["Pati load", "Binabasa ang promo, halaga at convenience fee mula sa resibo ng load."],
      ["Shift ng kaha", "Magsimula sa panimulang cash. Pagsara mo, makikita agad kung sobra o kulang."],
      ["Report sa kahit anong petsa", "Kita, cash at wallet totals. I-print o i-export sa CSV para sa Excel."],
      ["Para sa may cashier", "I-invite sila gamit ang code. Sila ang magtatala; ikaw ang may hawak ng fee at settings."],
      ["Gumagana kahit walang signal", "Tuloy lang ang pagtatala offline. Kusa itong magsi-sync pagbalik ng internet."],
      ["Naii-install na parang app", "Sa Android at iPhone, diretso mula sa browser. Hindi na kailangan ng app store."],
      ["Protektadong sign-in", "Password at authenticator code. Hindi kailanman hihingin ng Ledgerly ang MPIN mo."]
    ],
    ceb: [
      ["Upat ka wallet, usa ra ka app", "GCash, Maya, GoTyme ug MariBank. Matag usa naay kaugalingong balance, QR ug fee."],
      ["Ikaw ang magbuot sa fee", "I-set ang fee matag kantidad sa matag wallet, pananglitan ₱10 hangtod ₱500, ₱20 hangtod ₱1,000, ug 2% kung labaw pa."],
      ["Basahon ang resibo sa imong phone", "Diha mismo sa imong device basahon ang screenshot. Dili kini i-upload."],
      ["Walay dobleng rekord", "Dili ma-record kaduha ang parehas nga reference number."],
      ["Apil ang load", "Basahon ang promo, kantidad ug convenience fee gikan sa resibo sa load."],
      ["Shift sa kaha", "Sugdi sa imong panimulang cash. Inig sira, makita dayon kung sobra o kulang."],
      ["Report sa bisan unsang petsa", "Kita, cash ug wallet totals. I-print o i-export sa CSV para sa Excel."],
      ["Para sa naay cashier", "I-invite sila gamit ang code. Sila ang mo-record; ikaw ang naghupot sa fee ug settings."],
      ["Mogana bisan walay signal", "Padayon lang og record bisan offline. Mo-sync ra kini inig balik sa internet."],
      ["Ma-install sama sa app", "Sa Android ug iPhone, diretso gikan sa browser. Dili na kinahanglan ang app store."],
      ["Protektado nga sign-in", "Password ug authenticator code. Dili gyud pangayoon sa Ledgerly ang imong MPIN."]
    ]
  },

  pricing: {
    en: { trial: "Free for the first 7 days", plans: [["Monthly", "₱1,500"], ["Annual", "₱16,200 (save 10%)"], ["Lifetime", "₱25,000 one-time"]], note: "No auto-renewal: you pay only when you choose to renew." },
    tl: { trial: "Libre sa unang 7 araw", plans: [["Monthly", "₱1,500"], ["Annual", "₱16,200 (tipid 10%)"], ["Lifetime", "₱25,000, isang bayad lang"]], note: "Walang auto-renew: magbabayad ka lang kapag ikaw mismo ang nag-renew." },
    ceb: { trial: "Libre sa unang 7 ka adlaw", plans: [["Monthly", "₱1,500"], ["Annual", "₱16,200 (tipid 10%)"], ["Lifetime", "₱25,000, kausa ra bayran"]], note: "Walay auto-renew: mobayad ka ra kung ikaw mismo ang mo-renew." }
  },

  faq: {
    en: [
      ["Does Ledgerly hold my money?", "No. Your money stays in your GCash, Maya or other wallet. Ledgerly only keeps the records."],
      ["Do I have to give my MPIN?", "Never. You type your MPIN only inside GCash."],
      ["What if I lose signal?", "Keep recording. Everything uploads when you're back online."]
    ],
    tl: [
      ["Hawak ba ng Ledgerly ang pera ko?", "Hindi. Nasa GCash, Maya o ibang wallet mo pa rin ang pera mo. Tala lang ang hawak ng Ledgerly."],
      ["Kailangan ko bang ibigay ang MPIN ko?", "Hindi kailanman. Sa loob lang ng GCash mo ita-type ang MPIN."],
      ["Paano kung mawalan ng signal?", "Tuloy lang ang pagtatala. Mag-a-upload ang lahat pagbalik ng internet."]
    ],
    ceb: [
      ["Ang Ledgerly ba ang naghupot sa akong kwarta?", "Dili. Naa gihapon sa imong GCash, Maya o laing wallet ang imong kwarta. Rekord ra ang gihuptan sa Ledgerly."],
      ["Kinahanglan ba nako ihatag ang akong MPIN?", "Dili gyud. Sa sulod ra sa GCash nimo i-type ang MPIN."],
      ["Unsaon kung mawad-an og signal?", "Padayon lang og record. Mo-upload ang tanan inig balik sa internet."]
    ]
  },

  facebook: {
    en: "Running a GCash cash-in / cash-out counter? Meet Ledgerly.\n\n✅ Tells you exactly how much to send, whether the fee is included or on top\n✅ Reads your GCash receipt and records it for you\n✅ Won't let the same receipt be recorded twice\n✅ Tallies your drawer every shift, so you know right away if you're over or short\n✅ Works with GCash, Maya, GoTyme and MariBank\n\nNo more calculator, no more notebook. Just your phone.\n\nTry it free for 7 days. Send us a message to get started.",
    tl: "May GCash cash-in / cash-out ka ba? Kilalanin ang Ledgerly.\n\n✅ Sinasabi kung magkano eksakto ang ise-send, kasama man o dagdag ang fee\n✅ Binabasa ang GCash receipt at itinatala para sa iyo\n✅ Hindi papayag na maitala nang dalawang beses ang parehong resibo\n✅ Tinatally ang kaha kada shift, kaya alam mo agad kung sobra o kulang\n✅ Para sa GCash, Maya, GoTyme at MariBank\n\nWala nang calculator, wala nang notebook. Cellphone mo lang.\n\nSubukan nang libre sa loob ng 7 araw. Mag-message lang sa amin para makapagsimula.",
    ceb: "Naa kay GCash cash-in / cash-out? Ilha ang Ledgerly.\n\n✅ Mosulti kung pila gyud ang i-send, apil man o dugang ang fee\n✅ Mobasa sa GCash receipt ug mo-record para nimo\n✅ Dili motugot nga ma-record kaduha ang parehas nga resibo\n✅ Mo-tally sa kaha matag shift, mahibaw-an dayon kung sobra o kulang\n✅ Para sa GCash, Maya, GoTyme ug MariBank\n\nWala nay calculator, wala nay notebook. Cellphone ra nimo.\n\nSulayi og libre sulod sa 7 ka adlaw. I-message lang mi aron makasugod ka."
  },

  short: {
    en: "Cash-in, cash-out and load: computed, recorded, and your drawer balanced. Try Ledgerly free for 7 days.",
    tl: "Cash-in, cash-out at load: kuwentado, nakatala, at tally ang kaha. Subukan ang Ledgerly nang libre sa loob ng 7 araw.",
    ceb: "Cash-in, cash-out ug load: kuwentado, narekord, ug tally ang kaha. Sulayi ang Ledgerly og libre sulod sa 7 ka adlaw."
  },
  hashtags: "#Ledgerly #CashInCashOut #EwalletOutlet #SariSariStore #NegosyoPH #ELoad",

  // Burned into video/ledgerly-<lang>.mp4. "at" is when each caption appears.
  captions: {
    at: ["0:00", "0:09", "0:15", "0:29", "0:40", "0:47", "0:55", "1:00", "1:06", "1:15", "1:24"],
    en: [
      "Secure sign-in with your authenticator code",
      "Every wallet, your balance and today's shift on one screen",
      "Cash-in: enter the cash, answer “Fee included?” and Ledgerly tells you exactly how much to send",
      "Add the GCash receipt. Ledgerly reads the amount and reference for you",
      "Recorded, with a receipt you can print",
      "Cash-out: show your QR, then add the receipt you received",
      "Selling load? Record it the same way",
      "GCash, Maya, GoTyme and MariBank, all in one app",
      "Today's earnings, cash and wallet totals, ready to print or export",
      "Close your shift and see right away if the drawer balances",
      "End card: Every cash-in, cash-out and load, recorded right. Try it free for 7 days."
    ],
    tl: [
      "Ligtas na pag-sign in gamit ang authenticator code",
      "Lahat ng wallet, balance at shift mo, nasa iisang screen",
      "Cash-in: ilagay ang cash, sagutin ang “Kasama na ang fee?” at sasabihin ng Ledgerly kung magkano ang ise-send",
      "I-add ang GCash receipt. Ledgerly na ang babasa ng amount at reference",
      "Nakatala na, may resibong puwedeng i-print",
      "Cash-out: ipakita ang QR mo, tapos i-add ang natanggap na receipt",
      "Nagbebenta ng load? Ganoon din kadaling itala",
      "GCash, Maya, GoTyme at MariBank, lahat sa iisang app",
      "Kita, cash at wallet totals ngayong araw, handang i-print o i-export",
      "Isara ang shift at makita agad kung tama ang laman ng kaha",
      "End card: Bawat cash-in, cash-out at load, tama ang tala. Subukan nang libre sa 7 araw."
    ],
    ceb: [
      "Luwas nga pag-sign in gamit ang authenticator code",
      "Tanang wallet, balance ug shift nimo, naa sa usa ka screen",
      "Cash-in: ibutang ang cash, tubaga ang “Apil na ang fee?” ug ang Ledgerly na ang mosulti pila ang i-send",
      "I-add ang GCash receipt. Ang Ledgerly na ang mobasa sa amount ug reference",
      "Na-record na, naay resibo nga ma-print",
      "Cash-out: ipakita ang imong QR, dayon i-add ang nadawat nga receipt",
      "Nagbaligya og load? Parehas ra ka sayon i-record",
      "GCash, Maya, GoTyme ug MariBank, tanan sa usa ka app",
      "Kita, cash ug wallet totals karong adlawa, andam i-print o i-export",
      "Isira ang shift ug makita dayon kung sakto ang sulod sa kaha",
      "End card: Matag cash-in, cash-out ug load, sakto ang rekord. Sulayi og libre sulod sa 7 ka adlaw."
    ]
  },

  // web/<file> on the page; snapshots/ledgerly-<file> is the full-size copy.
  snapshots: [
    { file: "02-dashboard.jpg", en: "Your wallets, balance and shift at a glance", tl: "Wallet, balance at shift, kita agad", ceb: "Wallet, balance ug shift, makita dayon" },
    { file: "04-cash-in-calculator.jpg", en: "Fee included or on top? Ledgerly works out what to send", tl: "Kasama o dagdag ang fee? Ledgerly ang magkukuwenta", ceb: "Apil o dugang ang fee? Ang Ledgerly ang mokuwenta" },
    { file: "05-cash-in-review.jpg", en: "Reads the amount and reference from the receipt", tl: "Binabasa ang amount at reference sa resibo", ceb: "Basahon ang amount ug reference sa resibo" },
    { file: "06-cash-in-review-bottom.jpg", en: "Check the details, then record", tl: "I-check ang detalye, saka itala", ceb: "Susiha ang detalye, dayon i-record" },
    { file: "07-cash-in-recorded.jpg", en: "Recorded, with a receipt you can print", tl: "Nakatala na, may resibong mapi-print", ceb: "Na-record na, naay resibo nga ma-print" },
    { file: "08-cash-out-qr.jpg", en: "Cash-out: the customer scans your QR", tl: "Cash-out: i-scan ng customer ang QR mo", ceb: "Cash-out: i-scan sa customer ang imong QR" },
    { file: "09-load.jpg", en: "Load sales, recorded from the receipt", tl: "Benta ng load, itinatala mula sa resibo", ceb: "Baligya sa load, i-record gikan sa resibo" },
    { file: "10-dashboard-maya.jpg", en: "Switch between GCash, Maya, GoTyme and MariBank", tl: "Lipat-lipat sa GCash, Maya, GoTyme at MariBank", ceb: "Balhin-balhin sa GCash, Maya, GoTyme ug MariBank" },
    { file: "11-ledger.jpg", en: "Earnings, cash and wallet totals for any date", tl: "Kita, cash at wallet totals sa kahit anong petsa", ceb: "Kita, cash ug wallet totals sa bisan unsang petsa" },
    { file: "12-ledger-list.jpg", en: "Every record shows which way the money moved", tl: "Kita sa bawat tala kung saan napunta ang pera", ceb: "Makita sa matag rekord asa naadto ang kwarta" },
    { file: "13-close-shift.jpg", en: "Close the shift: the drawer balances", tl: "Isara ang shift: tally ang kaha", ceb: "Isira ang shift: tally ang kaha" },
    { file: "03-dashboard-shift.jpg", en: "Today's fees and volume, right on the dashboard", tl: "Fee at volume ngayong araw, nasa dashboard", ceb: "Fee ug volume karong adlawa, naa sa dashboard" },
    { file: "01-sign-in.jpg", en: "Protected sign-in", tl: "Protektadong sign-in", ceb: "Protektado nga sign-in" }
  ],

  disclaimer: {
    en: "Ledgerly is an independent record-keeping app. It is not affiliated with, endorsed by, or connected to GCash, Maya, GoTyme or MariBank. Ledgerly does not hold funds or move money.",
    tl: "Ang Ledgerly ay isang independent na app para sa pagtatala. Hindi ito kaanib, inendorso, o konektado sa GCash, Maya, GoTyme o MariBank. Hindi humahawak o naglilipat ng pera ang Ledgerly.",
    ceb: "Ang Ledgerly usa ka independent nga app para sa pag-rekord. Dili kini kauban, gi-endorso, o konektado sa GCash, Maya, GoTyme o MariBank. Dili mohupot o mobalhin og kwarta ang Ledgerly."
  }
};
