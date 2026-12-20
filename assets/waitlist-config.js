/* Swich Remit waitlist — form options and rules.
 * Shared by the browser (waitlist.html) and the server (api/waitlist.js),
 * and kept identical to the waitlist app (www/app.js) so both write the same data.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WAITLIST = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CITIES = ['Karachi','Lahore','Islamabad','Rawalpindi','Faisalabad','Multan','Peshawar','Quetta','Hyderabad','Gujranwala','Sialkot','Sargodha','Bahawalpur','Sukkur','Abbottabad','Mardan','Gujrat','Sahiwal','Rahim Yar Khan','Larkana','Jhelum','Sheikhupura','Kasur','Okara','Dera Ismail Khan','Mingora (Swat)','Mirpur (AJK)','Muzaffarabad','Gilgit','Skardu','Other'];
  const PLATFORMS = ['Upwork','Fiverr','Freelancer.com','Toptal','PeoplePerHour','Guru','Contra','99designs','Behance / Dribbble','LinkedIn','Direct clients','Other'];
  const F_SERV = ['Web development','Mobile app development','Software development','UI/UX design','Graphic design','Video editing & animation','Content writing','Copywriting','Translation','Digital marketing','SEO','Social media management','Virtual assistance & data entry','Data science & AI/ML','DevOps & cloud','Cyber security','QA & testing','Game development','E-commerce (Shopify, Amazon)','Accounting & bookkeeping','Customer support','Voice-over & audio','Photography','Architecture & CAD','Tutoring & e-learning','Other'];
  const B_SERV = ['IT services','Web & app development','Software & SaaS','Consultancy','Cyber security','Finance & accounting','Content writing','E-books & digital publishing','Digital marketing','BPO & call centre','Design & creative','Data & AI services','Game development','E-commerce services','Education & e-learning','Medical billing & healthcare IT','Engineering & CAD','Other'];
  const BANKS = ['HBL','Meezan Bank','UBL','MCB Bank','Allied Bank','Bank Alfalah','Bank Al Habib','Faysal Bank','Standard Chartered','Askari Bank','JS Bank','Habib Metropolitan','National Bank of Pakistan','Soneri Bank','Dubai Islamic Bank','BankIslami','Bank of Punjab','MCB Islamic','Al Baraka Bank','SadaPay','NayaPay','Easypaisa','JazzCash','Other'];
  const AMT_I = ['Under $250','$250 – $1,000','$1,000 – $5,000','$5,000 – $20,000','Over $20,000'];
  const AMT_B = ['Under $1,000','$1,000 – $5,000','$5,000 – $25,000','$25,000 – $100,000','Over $100,000'];
  const TXN = ['1 – 5','6 – 20','21 – 50','51 – 100','Over 100'];
  const WDR = ['1 – 2','3 – 5','6 – 10','Over 10'];
  const REG = ['US','UK','EUR','AED'];
  const YN = ['Yes','No'];
  // Which fields each profile type sees (A = freelancer, B = remote worker, C = business)
  const SET = {
    freelancer: ['platforms','fserv','amt','txn','wdr','pseb','bank','regions','vcard'],
    remote:     ['amt','txn','wdr','pseb','bank','regions','vcard'],
    business:   ['bserv','ntn','amt','txn','wdr','pseb','bank','regions']
  };
  const LBL = { platforms:'Platforms you work on', fserv:'Services offered', bserv:'Services offered', ntn:'Company NTN', amt:'Average incoming payment', txn:'Incoming payments per month', wdr:'Withdrawals to PKR per month', pseb:'PSEB registered?', bank:'Bank for withdrawals', regions:'Collection accounts needed', vcard:'Need a virtual card?', name:'Full name', email:'Email', city:'City', type:'Profile type' };
  // Column names in the `waitlist` table
  const COL = { platforms:'platforms', fserv:'services', bserv:'services', ntn:'company_ntn', amt:'avg_incoming_amount', txn:'monthly_incoming_txns', wdr:'monthly_pkr_withdrawals', pseb:'pseb_registered', bank:'withdrawal_bank', regions:'collection_regions', vcard:'needs_virtual_card' };
  const MULTI = ['platforms','fserv','bserv','regions'];
  const BASE_COUNT = 1825; // launch number; keep in sync with waitlist_status() in Supabase

  function optionsFor(k, type) {
    return {
      platforms: PLATFORMS, fserv: F_SERV, bserv: B_SERV,
      amt: type === 'business' ? AMT_B : AMT_I, txn: TXN, wdr: WDR,
      pseb: YN, bank: BANKS, regions: REG, vcard: YN
    }[k];
  }
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
  const ntnOk = v => /^\d{7}-?\d$/.test(String(v || '').trim());

  /* Validates a submission { name, email, city, type, vals:{...} }.
   * Returns { missing: [field keys], row } — row is ready to insert when missing is empty. */
  function check(d) {
    const m = [];
    const vals = (d && d.vals) || {};
    const name = String((d && d.name) || '').trim();
    const email = String((d && d.email) || '').trim().toLowerCase();
    if (!name || name.length > 120) m.push('name');
    if (!emailOk(email) || email.length > 200) m.push('email');
    if (!CITIES.includes(d && d.city)) m.push('city');
    const type = d && d.type;
    if (!SET[type]) { m.push('type'); return { missing: m, row: null }; }
    const row = { email, full_name: name, city: d.city, profile_type: type };
    SET[type].forEach(k => {
      let v = vals[k];
      if (k === 'ntn') {
        if (!ntnOk(v)) m.push('ntn'); else row[COL[k]] = String(v).trim();
        return;
      }
      const opts = optionsFor(k, type);
      if (MULTI.includes(k)) {
        if (!Array.isArray(v) || !v.length || v.some(x => !opts.includes(x))) { m.push(k); return; }
        v = Array.from(new Set(v));
        if (k === 'platforms' && v.includes('Other')) {
          const other = String(vals.platformsOther || '').trim().slice(0, 80);
          if (!other) { m.push(k); return; }
          v = v.map(x => x === 'Other' ? 'Other: ' + other : x);
        }
        row[COL[k]] = v;
      } else {
        if (!opts.includes(v)) { m.push(k); return; }
        row[COL[k]] = (k === 'pseb' || k === 'vcard') ? v === 'Yes' : v;
      }
    });
    return { missing: Array.from(new Set(m)), row };
  }

  return { CITIES, PLATFORMS, F_SERV, B_SERV, BANKS, AMT_I, AMT_B, TXN, WDR, REG, SET, LBL, COL, MULTI, BASE_COUNT, optionsFor, check, emailOk, ntnOk };
});
