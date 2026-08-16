// ══════════════════════════════════════════════
// TREE — decision tree nodes  (generated from index.html)
// Edit index.html and re-run: npm run split-mirror
// ══════════════════════════════════════════════

const T = {
root:{q:'What is the auctioneer asking about?',o:[
{h:'Platform'},
{l:'Auction Flex 360 (AF360)',n:'af360'},
{l:'Auction Flex Desktop',n:'desk'},
{l:'MyHiBid (auctioneer portal)',n:'myhibid'},
{h:'Service / feature'},
{l:'Global Payments',n:'gp'},
{l:'Hardware',n:'hardware'},
{l:'Cloud',n:'cloud'},
{h:'Account'},
{l:'Billing & subscription',n:'billing'},
{l:'Upgrade or switch platforms',n:'upgrade'},
{h:'Not sure'},
{l:'Troubleshoot an error',n:'errors'},
]},
af360:{q:'What is the AF360 issue?',o:[
{l:'Get started',n:'af360-start'},
{l:'Create a new auction',n:'af360-new'},
{l:'Build your catalog (lots & images)',n:'af360-lots-menu'},
{l:'Connect & upload to HiBid',n:'af360-connect'},
{l:'Run a live auction',n:'af360-live'},
{l:'Close out an auction',n:'af360post'},
{l:'Pull reports',n:'af360-reports-menu'},
{l:'Collect payments (Global Payments)',n:'af360-gp'},
{l:'Unstick a frozen process',n:'af360-stuck'},
{l:'Troubleshoot an error',n:'err360'},
]},

// ── Getting started ─────────────────────────────
'af360-start':{q:'What part of getting started?',o:[
{l:'Understanding AF360 + HiBid (overview)',d:{type:'kb',title:'AF360 — Understanding AF360 + HiBid',note:'How AF360 manages auctions and syncs online listings/bidding through HiBid.',steps:'af360-start',reply:'af360-getting-started',url:'971178242',links:[{label:'Help — Understanding AF360 and HiBid',href:'https://help.auctionflex360.com/en/articles/12771897-understanding-auction-flex-360-and-hibid'}],tag:'Auction Flex 360',sla:SN}},
{l:'Company & User Setup',d:{type:'hub',title:'AF360 — Company & User Setup',note:'Company profile, users, branding. Step 1 of a new account.',steps:'af360-company-setup',reply:'af360-company-setup',url:'971505909',links:[{label:'Help — Company & User Setup',href:'https://help.auctionflex360.com/en/articles/11730899-company-user-setup-overview'}],tag:'Company / Company Name',sla:SN}},
{l:'Auctioneer Support home (agent KB)',d:{type:'kb',title:'Auctioneer Support — AF360',note:'Internal hub linking all AF360 agent guides.',steps:'af360-start',reply:'af360-getting-started',url:'959774736',tag:'Auction Flex 360',sla:SN}},
]},

// ── Create an auction ────────────────────────────
'af360-new':{q:'What part of auction creation?',o:[
{l:'New auction (type, dates)',d:{type:'hub',title:'AF360 — Create a new auction',note:'HiBid online-timed vs Traditional in-person / Webcast. Start=upload date, End=close date.',steps:'af360-new-auction',reply:'af360-new-auction',url:'971636903',links:[{label:'Help — Creating a New Auction',href:'https://help.auctionflex360.com/en/articles/11730917-creating-a-new-auction'}],tag:'Auction (general)',sla:SN}},
{l:'Copy from previous auction',d:{type:'hub',title:'AF360 — Copy Auction',note:'Copy Auction tab → select source → copy settings. Always review dates/terms/BP before publish.',steps:'af360-new-auction',reply:'af360-new-auction',links:[{label:'Help — Creating a New Auction',href:'https://help.auctionflex360.com/en/articles/11730917-creating-a-new-auction'}],tag:'Auction (general)',sla:SN}},
{l:'Auction details (terms, BP, tax, shipping)',d:{type:'hub',title:'AF360 — Creating Auction Details',note:'Auction type · code · terms · tax · shipping · handling · New Lot Defaults.',steps:'af360-auction-details',reply:'af360-auction-details',url:'971145343',links:[{label:'Help — Creating Auction Details',href:'https://help.auctionflex360.com/en/articles/11994535-creating-auction-details-in-360'}],tag:'Auction (general)',sla:SN}},
{l:'Pre-launch checklist',d:{type:'hub',title:'AF360 — Auction Upload Checklist',note:'5-step review: Details · Upload Settings · Lots · GP · HiBid pairing.',steps:'af360-new-checklist',reply:'af360-checklist',url:'971931731',links:[{label:'Help — Upload Checklist',href:'https://help.auctionflex360.com/en/articles/12771579-auction-upload-checklist'}],tag:'Auction go live',sla:SN}},
]},

// ── Cataloging / lots ───────────────────────────
'af360-lots-menu':{q:'What cataloging topic?',o:[
{l:'Cataloging overview',d:{type:'kb',title:'AF360 — Cataloging lots',note:'Lot #, seller, qty, title, description, media. Manual vs scan vs mass import.',steps:'af360-cat-new',reply:'af360-catalog',url:'971374768',links:[{label:'Help — Cataloging Lots',href:'https://help.auctionflex360.com/en/articles/11730911-cataloging-lots-in-your-auction'}],tag:'Auction Cataloguing',sla:SN}},
{l:'New lot (fields, Save options)',d:{type:'hub',title:'AF360 — Add a new lot',note:'Save / Next, Save / Edit, Save / Copy to Next.',steps:'af360-cat-new',reply:'af360-catalog',links:[{label:'Help — Cataloging Lots',href:'https://help.auctionflex360.com/en/articles/11730911-cataloging-lots-in-your-auction'}],tag:'Auction Cataloguing',sla:SN}},
{l:'Lot Creation Checklist',d:{type:'kb',title:'AF360 — Lot Creation Checklist',note:'Quality check for each lot before upload.',steps:'af360-lot-checklist',reply:'af360-lot-checklist',url:'971374787',links:[{label:'Help — Lot Creation Checklist',href:'https://help.auctionflex360.com/en/articles/12710244-lot-creation-checklist-auction-flex-360'}],tag:'Auction Cataloguing',sla:SN}},
{l:'Scan Lot (UPC)',d:{type:'hub',title:'AF360 — Scan Lot (UPC)',note:'Camera scan or manual barcode entry. Great for open-box/returns.',steps:'af360-scan',reply:'af360-scan',url:'971571444',tag:'Auction Cataloguing',sla:SN}},
{l:'Mass import lots & images (CSV)',d:{type:'hub',title:'AF360 — Mass import',note:'CSV for lots; filenames 1-1, 1-2 for images. Lots must exist before images.',steps:'af360-mass-import',reply:'af360-mass-import',url:'971931712',tag:'Auction Cataloguing',sla:SN}},
{l:'Lot media / Media Gallery',d:{type:'kb',title:'AF360 — Lot Workspace: Media Gallery',note:'Drag/drop images. Clear, well-lit photos. Landscape preferred.',steps:'af360-media',reply:'af360-media',url:'971178299',links:[{label:'Help — Cataloging Lots',href:'https://help.auctionflex360.com/en/articles/11730911-cataloging-lots-in-your-auction'}],tag:'Auction Cataloguing',sla:SN}},
{l:'Sale order / delete / transfer',d:{type:'hub',title:'AF360 — Sale order & lot actions',note:'Set Equal to Lot #, All to 0, All to 99999999, custom. Delete/transfer selected lots.',steps:'af360-sale-order',reply:'af360-catalog',tag:'Auction Cataloguing',sla:SN}},
{l:'Shipping availability',d:{type:'hub',title:'AF360 — Shipping availability',note:'No Shipping · Shipping on All · Determined by Lot.',steps:'af360-shipping',reply:'af360-auction-details',url:'971374844',tag:'Auction (general)',sla:SN}},
{l:'Adding a Consignor',d:{type:'hub',title:'AF360 — Adding a Consignor',note:'Customers → New Customer → check Seller box → attach to lot in Pre-Auction → Lots.',steps:'af360-consignor',reply:'af360-consignor',url:'971636922',tag:'Consignors',sla:SN}},
]},

// ── Connect & upload to HiBid ───────────────────
'af360-connect':{q:'What connect/upload topic?',o:[
{l:'Pair AF360 to HiBid',d:{type:'hub',title:'AF360 — HiBid pairing',note:'Username ≠ email. Mgmt: Good Standing, Web Expire, Allow Uploads.',steps:'af360-pair',reply:'af360-upload',url:'971604148',links:[{label:'Help — Connect AF360 to HiBid',href:'https://help.auctionflex360.com/en/articles/12689381-connect-auction-flex-360-to-hibid'}],tag:'HiBid connection',sla:SN}},
{l:'Upload settings (before launch)',d:{type:'hub',title:'AF360 — Upload Settings',note:'CC=Authentication, Bidding Type, Timezone, Open/Close, Soft Close.',steps:'af360-upload-settings',reply:'af360-upload-settings',url:'971637036',links:[{label:'Help — Upload Settings',href:'https://help.auctionflex360.com/en/articles/12022779-upload-settings-in-auctionflex-360'}],tag:'Auction upload to HiBid',sla:SN}},
{l:'Upload auction to HiBid',d:{type:'hub',title:'AF360 — Upload Auction',note:'Auction Day → Upload Auction. Verify on my.hibid.com.',steps:'af360-upload',reply:'af360-upload',url:'971374806',links:[{label:'Help — Upload Auction to HiBid',href:'https://help.auctionflex360.com/en/articles/11730925-upload-auction-to-hibid'}],tag:'Auction upload to HiBid',sla:SN}},
{l:'Connect payment processor (GP)',d:{type:'hub',title:'AF360 — Connect Payment Processor',note:'Miscellaneous → Payment Processor → enter merchant credentials.',steps:'af360-gp-connect',reply:'af360-gp-connect',url:'971571405',tag:'Global Payments',sla:SN}},
{l:'Upload your company logo to HiBid',d:{type:'hub',title:'AF360 — Upload company logo to HiBid',note:'Primary Marketing Logo (registration) vs Site Logo/Banner. Max 250×350.',steps:'af360-logo',reply:'af360-logo',url:'971341991',tag:'Company / Company Name',sla:SN}},
{l:'GP card readers with AF360',d:{type:'hub',title:'AF360 — GP Card Readers',note:'Verifone P400 Plus / e285, US, network/IP, pre-auction setup. cedevice:: prefix on Device ID.',steps:'af360-card-readers',reply:'af360-card-readers',url:'971604189',tag:'GP Terminal',sla:SN}},
]},

// ── Live auction (check-in, clerking) ──────────
'af360-live':{q:'Live auction topic?',o:[
{l:'Quick live auction overview',d:{type:'kb',title:'AF360 — Quick Live Auction Overview',note:'End-to-end flow for live sale in AF360.',steps:'af360-live-overview',reply:'af360-live-overview',url:'971178261',tag:'Auction Clerking',sla:SN}},
{l:'Check-in bidders',d:{type:'hub',title:'AF360 — Check-in',note:'Find existing, add from previous, or create new. Permanent bidder batch.',steps:'af360-checkin',reply:'desk-checkin',url:'971374825',tag:'Auction Clerking',sla:SN}},
{l:'Missing invoices after live sale',d:{type:'hub',title:'AF360 — Missing invoices = not checked in',note:'Invoices only generate for checked-in bidders; reminder-sheet.',steps:'af360-missing-invoices',reply:'af360-missing-invoices',tag:'Auction Clerking',sla:SN}},
{l:'Clerking (pre-cataloged / on the fly)',d:{type:'hub',title:'AF360 — Clerking',note:'Grouping, splitting, hotkeys. Tab to advance.',steps:'af360-clerk',reply:'af360-clerk',url:'971342010',links:[{label:'Help — Clerking in AF360',href:'https://help.auctionflex360.com/en/articles/11730937-clerking-in-auction-flex-360'}],tag:'Auction Clerking',sla:SN}},
]},

af360post:{q:'What post-auction topic?',o:[
{l:'Full close workflow (5-step)',d:{type:'hub',title:'AF360 — 5-step close workflow',note:'Sync → pay → email → charge → collect.',steps:'af360-close',reply:'af360-close',url:'971931750',links:[{label:'Help — Closing an Online Auction',href:'https://help.auctionflex360.com/en/articles/11730973-closing-an-online-auction-in-af360'}],tag:'Auction Settlement',sla:SN}},
{l:'Sync lot data / Batch Clerk',d:{type:'hub',title:'AF360 — Sync Lot Data & Settlements',note:'Auction Day → Dashboard → Lot Stats → Batch Clerk.',steps:'af360-sync',reply:'af360-sync',url:'580780037',tag:'Auction Settlement',sla:SN}},
{l:'Settlements & tax',d:{type:'hub',title:'AF360 — Settlements',note:'Surcharges print on settlements. Lot-level tax selection even with Tax Exempt All.',steps:'af360-settlements',reply:'af360-settlements',url:'309723148',tag:'Auction Settlement',sla:SN}},
{l:'Send invoices / emails',d:{type:'kb',title:'AF360 — Sending Invoices',note:'Do NOT edit Subject/Body HTML when emailing.',steps:'af360-send-invoices',reply:'af360-send-invoices',url:'971931769',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Consolidated invoices (buyer=seller)',d:{type:'hub',title:'AF360 — Consolidated invoices',note:'Pre-Auction → Details → Use Consolidated Invoicing.',steps:'af360-consol',reply:'af360-consol',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Pay with Card on File / Record Payment',d:{type:'hub',title:'AF360 — Record a Payment',note:'Add Receipt → Global Payments → Pay with HiBid CC on File. Balance = $0.',steps:'af360-record-payment',reply:'af360-record-payment',url:'971538603',tag:'Global Payments',sla:SN}},
{l:'Partial refund (GP surcharge)',d:{type:'hub',title:'AF360 — Partial refund',note:'$10 principal with 3% surcharge = enter $10.30.',steps:'af360-refund',reply:'af360-refund',url:'971604169',tag:'GP Refund',sla:SN}},
{l:'Non-paying bidders (tax / income)',d:{type:'hub',title:'AF360 — Non-paying bidders',note:'For accurate tax/income reporting.',steps:'af360-nonpaying',reply:'af360-nonpaying',url:'381190170',tag:'Auction Settlement',sla:SN}},
{l:'Spinning lots in Lot Stats',d:{type:'hub',title:'AF360 — Spinning lots',note:'Data shifted — usually unrecoverable. Don\'t re-upload post-close.',steps:'af360-spinning',reply:'af360-spinning',url:'348192858',tag:'Auction Flex 360',sla:SN}},
{l:'Pay Consignors (Adding Consignor ref)',d:{type:'hub',title:'AF360 — Consignors',note:'Add consignor records; assign to lots; reconcile post-sale.',steps:'af360-consignors-pay',reply:'af360-consignors-pay',url:'971636922',tag:'Consignors',sla:SN}},
]},

// ── Reports ─────────────────────────────────────
'af360-reports-menu':{q:'What reports topic?',o:[
{l:'Reports overview & usage',d:{type:'kb',title:'AF360 — Reports',note:'Featured (PDF), Library (green=interactive, blue=PDF). Save, Favorite, Export.',steps:'af360-reports',reply:'af360-reports-detailed',url:'971178280',links:[{label:'Help — AF360 Reports',href:'https://help.auctionflex360.com/en/articles/11751860-auction-flex-360-reports'}],tag:'AF360 Reporting',sla:SN}},
{l:'Reports page (Auction Day)',d:{type:'hub',title:'AF360 — Reports (auction-level)',note:'Per-auction reports during/after the sale.',steps:'af360-reports-page',reply:'af360-reports-page',url:'971931827',links:[{label:'Help — AF360 Reports',href:'https://help.auctionflex360.com/en/articles/11751860-auction-flex-360-reports'}],tag:'AF360 Reporting',sla:SN}},
{l:'Reports Dashboard (cross-auction)',d:{type:'hub',title:'AF360 — Reports Dashboard',note:'Aggregated view across auctions.',steps:'af360-reports-dashboard',reply:'af360-reports-dashboard',url:'267911334',tag:'AF360 Reporting',sla:SN}},
{l:'Current Auctions dashboard',d:{type:'kb',title:'AF360 — Current Auctions Dashboard',note:'Metrics + live KPIs.',steps:'af360-current-dashboard',reply:'af360-current-dashboard',url:'972292206',links:[{label:'Help — Current Auctions Dashboard',href:'https://help.auctionflex360.com/en/articles/11887632-understanding-the-current-auctions-dashboard'}],tag:'AF360 Reporting',sla:SN}},
]},

// ── Global Payments in AF360 ────────────────────
'af360-gp':{q:'Which GP topic in AF360?',o:[
{l:'GP overview with AF360',d:{type:'kb',title:'AF360 — GP overview',note:'Card processor integration, batch, pay links.',steps:'af360-gp-overview',reply:'af360-gp-faq',url:'971604582',tag:'Global Payments',sla:SN}},
{l:'Run a GP test transaction',d:{type:'hub',title:'AF360 — GP test transaction',note:'Verify keys & integration before first sale — 8-step test.',steps:'af360-gp-test',reply:'af360-gp-test',url:'971342030',tag:'Global Payments',sla:SN}},
{l:'Process a refund (GP)',d:{type:'hub',title:'AF360 — Process a refund',note:'Original payment method only; 5–10 biz days.',steps:'af360-refund',reply:'af360-refund',url:'971604169',tag:'GP Refund',sla:SN}},
{l:'Card readers (Verifone P400 / e285)',d:{type:'hub',title:'AF360 — GP card readers',note:'Same-network, integrated keys, pre-auction setup. cedevice:: prefix.',steps:'af360-card-readers',reply:'af360-card-readers',url:'971604189',tag:'GP Terminal',sla:SN}},
{l:'GP contact info',d:{type:'kb',title:'GP contact information',note:'GP Client Care / Tech — routing numbers.',steps:'af360-gp-contact',reply:'af360-gp-contact',url:'972292444',tag:'Global Payments',sla:SN}},
{l:'GP FAQ',d:{type:'kb',title:'GP FAQ',note:'Common questions and answers.',steps:'af360-gp-faq',reply:'af360-gp-faq',url:'971932364',tag:'Global Payments',sla:SN}},
{l:'Other help — GP (AF360)',d:{type:'kb',title:'Other help — GP (AF360)',note:'Agent reference page grouping GP-AF360 topics.',steps:'af360-gp-faq',reply:'af360-gp-faq',url:'971636980',tag:'Global Payments',sla:SN}},
]},

// ── Something stuck (Utilities) ─────────────────
'af360-stuck':{q:'What is stuck?',o:[
{l:'Upload stuck',d:{type:'hub',title:'AF360 — Upload stuck',note:'Utilities: "Auction Stuck While Uploading". Needs Auction ID.',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Auction upload to HiBid',sla:SN}},
{l:'Batch clerking stuck',d:{type:'hub',title:'AF360 — Batch clerking stuck',note:'Utilities: "Batch Clerking Stuck".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Auction Clerking',sla:SN}},
{l:'Batch CC cancel reset',d:{type:'hub',title:'AF360 — Batch CC cancel reset',note:'Utilities: "Batch Process CC Cancel Reset".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Global Payments',sla:SN}},
{l:'Invoice send stuck',d:{type:'hub',title:'AF360 — Invoice send stuck',note:'Utilities: "Clear Stuck Cancel Batch Invoice Send".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Get organization from email',d:{type:'hub',title:'AF360 — Get Org from email',note:'Utilities: lookup org(s) attached to a user/org email.',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Auction Flex 360',sla:SN}},
]},
desk:{q:'What is the Desktop issue?',o:[
{l:'Before the sale (setup, catalog, customers, HiBid upload)',n:'desk-before'},
{l:'Day of the sale (check-in, clerking, checkout)',n:'desk-day'},
{l:'After the sale (download, invoices, consignors, reports, messaging)',n:'desk-after'},
{l:'Collect payments (Global Payments)',n:'desk-gp'},
{l:'Fix a buyer\'s premium issue',n:'desk-bp'},
{l:'Fix a networking error',n:'desk-net'},
{l:'Troubleshoot an error',n:'errdesk'},
]},

// ── Desktop lifecycle buckets ──
'desk-before':{q:'What do you need to do before the sale?',o:[
{l:'Set up your company',n:'desk-setup-menu'},
{l:'Build your catalog (lots & images)',n:'desk-pre'},
{l:'Manage customers & mailing lists',n:'desk-cust'},
{l:'Upload to HiBid',n:'desk-upload-menu'},
]},

'desk-after':{q:'What do you need to do after the sale?',o:[
{l:'Download from HiBid',n:'desk-download'},
{l:'Create & send invoices',n:'desk-invoice'},
{l:'Pay consignors / handle unsold',n:'desk-consignors'},
{l:'Pull reports',n:'desk-reports'},
{l:'Send post-auction messages',d:{type:'hub',title:'Desktop — Post-Auction Messaging',note:'Bulk-email winners/losers/consignors after the sale.',steps:'desk-post-msg',reply:'desk-post-msg',url:'971932028',tag:'Auction Email',sla:SN}},
]},

// ── Setup / Company ─────────────────────────────
'desk-setup-menu':{q:'What part of setup?',o:[
{l:'Auction setup (new auction, dates, terms)',d:{type:'hub',title:'Desktop — Auction setup',note:'New auction, type, dates, seller check-in settings.',steps:'desk-setup',url:'971932086',tag:'Auction (general)',sla:SN}},
{l:'Company Info (name, address, logo)',d:{type:'hub',title:'Desktop — Company Info',note:'Legal name, address, contact, logo.',steps:'desk-company-info',reply:'desk-company-info',url:'972292307',tag:'Company / Company Name',sla:SN}},
{l:'Account Information (activation key, HiBid login)',d:{type:'hub',title:'Desktop — Account Information',note:'Activation key + HiBid login stored for uploads.',steps:'desk-account-info',reply:'desk-account-info',url:'971604383',tag:'Auction Flex Activation Key',sla:SN}},
{l:'Email / SMTP (Gmail, Yahoo)',d:{type:'hub',title:'Desktop — SMTP Email Server',note:'Gmail/Yahoo require App Passwords. Test send to verify.',steps:'desk-smtp',reply:'desk-smtp',url:'971932290',tag:'Auction Email',sla:SN}},
{l:'Buyer Charges (BP, fees)',d:{type:'hub',title:'Desktop — Buyer Charges',note:'B Charges in Auction Setup. Hierarchical vs Cumulative. Report 51.',steps:'desk-buyer-charges',reply:'desk-buyer-charges',url:'971538910',tag:'Auction (general)',sla:SN}},
{l:'Auction Terminology (glossary)',d:{type:'kb',title:'Desktop — Auction Terminology',note:'Glossary of AF Desktop terms.',steps:'desk-terminology',reply:'desk-terminology',url:'972685398',tag:'AF Legacy',sla:SN}},
]},

// ── Pre-Auction (lots, images) ──────────────────
'desk-pre':{q:'What pre-auction topic?',o:[
{l:'Lot Workspace overview',d:{type:'kb',title:'Desktop — Lot Workspace',note:'Grid view; Detailed vs Fast Entry; Catalog by Images/Barcode; Visi-Lotter; Renumber; Sale Order.',steps:'desk-lots-overview',reply:'desk-lots-overview',url:'971538930',tag:'Auction Cataloguing',sla:SN}},
{l:'Lot images / Q-Picker / Batch Resizer',d:{type:'hub',title:'Desktop — Lot images',note:'Add pictures; Destination Path Invalid fix; Q-Picker and Batch Image Resizer.',steps:'desk-lot-images',reply:'desk-lot-images',url:'971637290',tag:'Auction Cataloguing',sla:SN}},
{l:'Fast Lot Entry',d:{type:'hub',title:'Desktop — Fast Lot Entry',note:'Keyboard-first entry. Set New Lot Defaults first.',steps:'desk-fast-entry',reply:'desk-fast-entry',url:'972226824',tag:'Auction Cataloguing',sla:SN}},
{l:'Detailed Entry',d:{type:'hub',title:'Desktop — Detailed Entry',note:'Full editor with overrides and multiple images.',steps:'desk-detailed-entry',reply:'desk-detailed-entry',url:'971604421',tag:'Auction Cataloguing',sla:SN}},
{l:'Sale Order (sequence lots)',d:{type:'hub',title:'Desktop — Sale Order',note:'Equal to Lot # / All 0 / All 99999999 / Custom.',steps:'desk-sale-order',reply:'desk-sale-order',url:'971538949',tag:'Auction Cataloguing',sla:SN}},
{l:'Advanced Renumber (bulk)',d:{type:'hub',title:'Desktop — Advanced Renumber',note:'Renumber range; back up first; do BEFORE upload to HiBid.',steps:'desk-renumber',reply:'desk-renumber',url:'972325060',tag:'Auction Cataloguing',sla:SN}},
{l:'Print Lot Labels (Dymo)',d:{type:'hub',title:'Desktop — Print Lot Labels',note:'Dymo 400/450, 500/550 Turbo, 4XL. Model-specific driver.',steps:'desk-lot-labels',reply:'desk-lot-labels',url:'971932182',tag:'Auction Cataloguing',sla:SN}},
{l:'Visi-Lotter (visual arrangement)',d:{type:'hub',title:'Desktop — Visi-Lotter',note:'Drag-and-drop lot layout tool.',steps:'desk-visi-lotter',reply:'desk-visi-lotter',url:'971637252',tag:'Auction Cataloguing',sla:SN}},
{l:'Move passed lots to next auction',d:{type:'hub',title:'Desktop — Move passed lots',note:'Transfer unsold lots to a future sale.',steps:'desk-moving-lots',reply:'desk-moving-lots',url:'350584952',tag:'Auction Cataloguing',sla:SN}},
{l:'Catalog by Images / Barcode Images',d:{type:'hub',title:'Desktop — Catalog by Images',note:'Scan-driven cataloging flow.',url:'972292288',tag:'Auction Cataloguing',sla:SN}},
]},

// ── Customer Center ─────────────────────────────
'desk-cust':{q:'What customer-center topic?',o:[
{l:'Customer Center overview',d:{type:'kb',title:'Desktop — Customer Center',note:'Navigator → Customer Center. Search, filter, flag, batch.',steps:'desk-cust-overview',reply:'desk-cust-overview',url:'972226767',tag:'AF Legacy',sla:SN}},
{l:'Create / edit a customer',d:{type:'hub',title:'Desktop — Create/edit customer',note:'New Customer, fill fields, flag Seller for consignor.',steps:'desk-cust-create',reply:'desk-cust-create',url:'971604402',tag:'AF Legacy',sla:SN}},
{l:'Notes, flags, alerts',d:{type:'hub',title:'Desktop — Notes, flags, alerts',note:'Internal notes · visual flags · pop-up warnings.',steps:'desk-cust-notes',reply:'desk-cust-notes',url:'971637233',tag:'AF Legacy',sla:SN}},
{l:'Payment methods & tax settings',d:{type:'hub',title:'Desktop — Payment methods & tax',note:'Per-customer overrides. Tax Exempt requires cert.',steps:'desk-cust-pay-tax',reply:'desk-cust-pay-tax',url:'971932124',tag:'Tax (sales tax)',sla:SN}},
{l:'Master Email List',d:{type:'hub',title:'Desktop — Master Email List',note:'Manage mailing lists for bulk emails.',steps:'desk-master-email',reply:'desk-master-email',url:'971604563',tag:'Auction Email',sla:SN}},
{l:'Add Group from List',d:{type:'hub',title:'Desktop — Add Group from List',note:'Bulk-add customers to a group.',steps:'desk-add-group',reply:'desk-add-group',url:'971932163',tag:'AF Legacy',sla:SN}},
{l:'Batch Mark Tool (bulk flags)',d:{type:'hub',title:'Desktop — Batch Mark Tool',note:'Bulk flag many records. Back up first!',steps:'desk-batch-mark',reply:'desk-batch-mark',url:'971604441',tag:'AF Legacy',sla:SN}},
{l:'Import customers from spreadsheet',d:{type:'hub',title:'Desktop — Customer import',note:'Check-In → Advanced → Import Customers. Backup first.',steps:'desk-checkin-full',reply:'desk-checkin-full',url:'971506066',tag:'AF Legacy',sla:SN}},
]},

// ── Auction Day ─────────────────────────────────
'desk-day':{q:'What auction-day topic?',o:[
{l:'Check-in customers (standard)',d:{type:'hub',title:'Desktop — Check-in',note:'Navigator → Check-In Customers. Bid card + alerts.',steps:'desk-checkin-full',reply:'desk-checkin-full',url:'971342207',tag:'Auction Clerking',sla:SN}},
{l:'Check-in settings (required fields, scanner)',d:{type:'hub',title:'Desktop — Check-in settings',note:'Settings and Options → Check-In: required fields, 2D scanner.',steps:'desk-checkin-full',reply:'desk-checkin-full',url:'971506156',tag:'Auction Clerking',sla:SN}},
{l:'Print bid cards',d:{type:'hub',title:'Desktop — Print bid cards',note:'During/after check-in.',steps:'desk-bid-cards',reply:'desk-bid-cards',url:'972292326',tag:'Auction Clerking',sla:SN}},
{l:'Clerk a CATALOGUED auction',d:{type:'hub',title:'Desktop — Clerk catalogued',note:'Lot # pre-populates; Hammer + bid card; Tab to advance.',steps:'desk-clerk-cat',reply:'desk-clerk-cat',url:'971506175',tag:'Auction Clerking',sla:SN}},
{l:'Clerk a NON-catalogued auction',d:{type:'hub',title:'Desktop — Clerk non-catalogued',note:'Enter lot details live. No grouping/splitting.',steps:'desk-clerk-noncat',reply:'desk-clerk-noncat',url:'971506194',tag:'Auction Clerking',sla:SN}},
{l:'Clerking Grid settings',d:{type:'hub',title:'Desktop — Clerking Grid Settings',note:'Alt bid info, inventory type, auto backup, columns.',steps:'desk-clerk-settings',reply:'desk-clerk-settings',url:'971506213',tag:'Auction Clerking',sla:SN}},
{l:'Keyboard shortcuts',d:{type:'kb',title:'Desktop — Clerking shortcuts',note:'Tab / Enter / Lot#+ / Arrows / Esc.',steps:'desk-shortcuts',reply:'desk-shortcuts',url:'972226882',tag:'Auction Clerking',sla:SN}},
{l:'Alternate bids',d:{type:'hub',title:'Desktop — Alternate Bids',note:'Load pre-sale absentee/phone/max bids.',steps:'desk-alt-bids',reply:'desk-alt-bids',url:'972325101',tag:'Auction Clerking',sla:SN}},
{l:'Phone Bid Scheduler',d:{type:'hub',title:'Desktop — Phone Bid Scheduler',note:'Pre-schedule phone bidders + staff assignments.',steps:'desk-phone-bids',reply:'desk-phone-bids',url:'972226862',tag:'Auction Clerking',sla:SN}},
{l:'Auto-clerk using Alt Bids',d:{type:'hub',title:'Desktop — Auto-Clerk with Alt Bids',note:'Run the auction from pre-loaded bids. Review results.',steps:'desk-auto-clerk',reply:'desk-auto-clerk',url:'971539075',tag:'Auction Clerking',sla:SN}},
{l:'Email alt bid results',d:{type:'hub',title:'Desktop — Email Alt Bid Results',note:'Post-sale notifications to alt bidders.',steps:'desk-email-alt-results',reply:'desk-email-alt-results',url:'971932310',tag:'Auction Email',sla:SN}},
{l:'Checkout / invoicing',d:{type:'hub',title:'Desktop — Checkout',note:'New invoice per checkout by default; configurable.',steps:'desk-checkout-full',reply:'desk-checkout-full',url:'971604460',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Checkout to existing invoice (merge)',d:{type:'hub',title:'Desktop — Checkout to existing',note:'Settings → Checkout → Checkout to Existing Invoice.',steps:'desk-checkout-existing',reply:'desk-checkout-existing',url:'374767617',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Check-Out Presenter (customer display)',d:{type:'hub',title:'Desktop — Check-Out Presenter',note:'Customer-facing display at checkout.',steps:'desk-checkout-presenter',reply:'desk-checkout-presenter',url:'971539045',tag:'Invoices (auctioneer)',sla:SN}},
]},

// ── Upload to HiBid ─────────────────────────────
'desk-upload-menu':{q:'What upload topic?',o:[
{l:'Upload auction to HiBid',d:{type:'hub',title:'Desktop — Upload Auction to HiBid',note:'Internet tab → Upload → verify on my.hibid.com.',steps:'desk-upload-hibid',reply:'desk-upload-hibid',url:'972292265',tag:'Auction upload to HiBid',sla:SN}},
{l:'Soft Close Grouping',d:{type:'hub',title:'Desktop — Soft Close Grouping',note:'Configure which lots extend together during soft close.',steps:'desk-soft-close',reply:'desk-soft-close',url:'376406019',tag:'Auction upload to HiBid',sla:SN}},
{l:'Upload errors (XML / Image)',d:{type:'hub',title:'Desktop — Upload errors',note:'XML Error (2 types), AFM Image.jpg not uploaded, networking errors.',steps:'desk-upload-errors',reply:'desk-upload-errors',url:'453181634',tag:'Auction upload to HiBid',sla:SN}},
{l:'Upload Auction Error (generic)',d:{type:'hub',title:'Desktop — Upload Auction Error',note:'Check internet, firewall, AF version.',url:'319389726',tag:'Auction upload to HiBid',sla:SN}},
{l:'Image not uploaded (AFM Image.jpg)',d:{type:'hub',title:'Desktop — Image not uploaded',note:'Usually images too large → Batch Image Resizer (local only).',steps:'desk-upload-errors',reply:'desk-upload-errors',url:'473628702',tag:'Auction upload to HiBid',sla:SN}},
]},

// ── Download from HiBid ─────────────────────────
'desk-download':{q:'What download topic?',o:[
{l:'Download auction (final results)',d:{type:'hub',title:'Desktop — Download from HiBid',note:'Pulls online results into Desktop for invoicing (like AF360 Batch Clerk).',steps:'desk-download-auction',reply:'desk-download-auction',url:'971538852',tag:'Auction upload to HiBid',sla:SN}},
{l:'Download bids & bidders (pre-checkout)',d:{type:'hub',title:'Desktop — Download Bids & Bidders',note:'Pulls bidder registrations and running bids.',steps:'desk-download-bids',reply:'desk-download-bids',url:'972292386',tag:'Auction upload to HiBid',sla:SN}},
]},

// ── Invoicing ───────────────────────────────────
'desk-invoice':{q:'What invoicing topic?',o:[
{l:'Settlements vs Invoices (explanation)',d:{type:'kb',title:'Settlements vs Invoices',note:'Settlement = statement (exists for every bidder). Invoice = optional self-pay link.',steps:'desk-settlements-vs-invoices',reply:'desk-settlements-vs-invoices',url:'971931788',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Create invoices',d:{type:'hub',title:'Desktop — Create Invoices',note:'Automatic from checkout, or manually from Invoices → New.',steps:'desk-create-invoice',reply:'desk-create-invoice',url:'971506264',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Edit an existing invoice',d:{type:'hub',title:'Desktop — Edit Invoice',note:'Adjust lines. Paid invoices may require receipt reversal.',steps:'desk-edit-invoice',reply:'desk-edit-invoice',url:'972325139',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Delete an invoice',d:{type:'hub',title:'Desktop — Delete Invoice',note:'Only if created in error AND no payment applied. Back up.',steps:'desk-delete-invoice',reply:'desk-delete-invoice',url:'971932270',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Add charges to a buyer invoice',d:{type:'hub',title:'Desktop — Add charges to invoice',note:'Shipping, handling, misc.',steps:'desk-add-charges',reply:'desk-add-charges',url:'972325120',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Email invoices',d:{type:'hub',title:'Desktop — Email Invoices',note:'Single or batch. SMTP must be configured.',steps:'desk-email-invoices',reply:'desk-email-invoices',url:'971506283',tag:'Auction Email',sla:SN}},
{l:'Print/Save ALL invoices (one PDF)',d:{type:'hub',title:'Desktop — Print/Save All Invoices',note:'End-of-sale archive bundle.',steps:'desk-print-all-invoices',reply:'desk-print-all-invoices',url:'454459413',tag:'Invoices (auctioneer)',sla:SN}},
{l:'How to invoice a bidder',d:{type:'hub',title:'Desktop — How to invoice a bidder',note:'End-to-end checkout → invoice path.',steps:'desk-create-invoice',reply:'desk-create-invoice',url:'971539026',tag:'Invoices (auctioneer)',sla:SN}},
]},

// ── Consignors & Unsold ─────────────────────────
'desk-consignors':{q:'What consignor / unsold topic?',o:[
{l:'Consignor Summary (per-consignor)',d:{type:'kb',title:'Desktop — Consignor Summary',note:'Lots sold, commissions, expenses, net payout.',steps:'desk-consignor-summary',reply:'desk-consignor-summary',url:'971539094',tag:'Consignors',sla:SN}},
{l:'Adjust consignor balance',d:{type:'hub',title:'Desktop — Adjust Consignor Balance',note:'Correct expense/commission/payout discrepancy with note.',steps:'desk-adjust-consignor',reply:'desk-adjust-consignor',url:'971604517',tag:'Consignors',sla:SN}},
{l:'Pay consignors (run payouts)',d:{type:'hub',title:'Desktop — Pay Consignors',note:'Pay Consignors Tool calculates net. Print checks, ACH, or cash.',steps:'desk-pay-consignors',reply:'desk-pay-consignors',url:'972226748',tag:'Consignors',sla:SN}},
{l:'Print consignor checks',d:{type:'hub',title:'Desktop — Print Consignor Checks',note:'Check stock + MICR alignment. Test on plain paper first.',steps:'desk-checks-consignors',reply:'desk-checks-consignors',url:'971604498',tag:'Consignors',sla:SN}},
{l:'Return unsold items to consignor',d:{type:'hub',title:'Desktop — Return Unsold Items',note:'Lots → filter unsold → Return to Consignor.',steps:'desk-return-unsold',reply:'desk-return-unsold',url:'971506232',tag:'Consignors',sla:SN}},
{l:'Auction Summary (post-sale overview)',d:{type:'kb',title:'Desktop — Auction Summary',note:'One-page overview. Lot counts, sold/passed, revenue, BP, tax.',steps:'desk-auction-summary',reply:'desk-auction-summary',url:'971342226',tag:'Auction Reports',sla:SN}},
]},

// ── Reports ─────────────────────────────────────
'desk-reports':{q:'Which report?',o:[
{l:'Auction Summary',d:{type:'kb',title:'Desktop — Auction Summary',note:'One-page overview.',steps:'desk-auction-summary',reply:'desk-auction-summary',url:'971342226',tag:'Auction Reports',sla:SN}},
{l:'Invoice Receipt Reports',d:{type:'kb',title:'Desktop — Invoice Receipt Reports',note:'Receipt-level detail per invoice.',steps:'desk-rep-invoice-receipt',reply:'desk-rep-invoice-receipt',url:'971604479',tag:'Auction Reports',sla:SN}},
{l:'Invoice Summary Reports',d:{type:'kb',title:'Desktop — Invoice Summary Reports',note:'All invoices for the auction.',steps:'desk-rep-invoice-summary',reply:'desk-rep-invoice-summary',url:'972325158',tag:'Auction Reports',sla:SN}},
{l:'Settlement Reports',d:{type:'kb',title:'Desktop — Settlement Reports',note:'Reconcile against GP deposits.',steps:'desk-rep-settlement',reply:'desk-rep-settlement',url:'349831282',tag:'Auction Settlement',sla:SN}},
{l:'Tax Reports',d:{type:'kb',title:'Desktop — Tax Reports',note:'Taxable sales, tax collected, exemptions.',steps:'desk-rep-tax',reply:'desk-rep-tax',url:'357269779',tag:'Tax (sales tax)',sla:SN}},
{l:'Buyer Summary',d:{type:'kb',title:'Desktop — Buyer Summary',note:'Per-bidder: lots won, totals, paid status.',steps:'desk-rep-buyer-summary',reply:'desk-rep-buyer-summary',url:'972750849',tag:'Auction Reports',sla:SN}},
{l:'Consignor Summary',d:{type:'kb',title:'Desktop — Consignor Summary',note:'Per-consignor: lots sold, commissions, expenses, net.',steps:'desk-consignor-summary',reply:'desk-consignor-summary',url:'971539094',tag:'Consignors',sla:SN}},
{l:'Post Event Reports (bundle)',d:{type:'kb',title:'Desktop — Post Event Reports',note:'Bundled post-sale pack: Summary + Invoice + Tax + Consignor + Settlement.',steps:'desk-rep-post-event',reply:'desk-rep-post-event',url:'125927600',tag:'Auction Reports',sla:SN}},
]},

// ── Global Payments (Desktop) ──────────────────
'desk-gp':{q:'Which GP topic (Desktop)?',o:[
{l:'CC Processing & Payments setup',d:{type:'hub',title:'Desktop — CC Processing Setup',note:'Maintain Settings → Payments → Credit Card types + Integrated CC Processing.',steps:'desk-gp-setup',reply:'desk-gp-setup',url:'972226902',tag:'Global Payments',sla:SN}},
{l:'Customer payment methods & tax',d:{type:'hub',title:'Desktop — Customer payment methods & tax',note:'Per-customer overrides; Tax Exempt with certificate.',steps:'desk-cust-pay-tax',reply:'desk-cust-pay-tax',url:'971932124',tag:'Tax (sales tax)',sla:SN}},
{l:'Process a refund (GP Legacy)',d:{type:'hub',title:'Desktop — GP Refund',note:'Full or partial. Desktop surcharge behavior differs from AF360.',steps:'desk-gp-refund',reply:'desk-gp-refund',url:'376274948',tag:'GP Refund',sla:SN}},
{l:'Disputes / Risk / Fraud',d:{type:'hub',title:'Desktop — GP Disputes & Fraud',note:'Fraud tools + chargeback routing to GP Corporate Disputes.',steps:'desk-gp-fraud',reply:'desk-gp-fraud',url:'971637357',tag:'GP Chargeback',sla:SN}},
{l:'Error 1730 (access rights)',d:{type:'hub',title:'Desktop — Error 1730',note:'Windows update issue. Cloud NOT affected. Recommend migration.',steps:'desk-1730',reply:'desk-1730',url:'972783692',tag:'1730 Error',sla:SN},ev:true},
{l:'Global Pay Error 401',d:{type:'hub',title:'Desktop — GP Error 401',note:'Auth/key mismatch — re-verify credentials.',steps:'desk-gp-401',reply:'desk-gp-401',url:'336560138',tag:'GP Error',sla:SN}},
{l:'GP Contact Info',d:{type:'kb',title:'Desktop — GP Contact Info',note:'GP Tech / GP Client Care routing numbers.',url:'971932337',tag:'Global Payments',sla:SN}},
]},
'desk-bp':{q:'What is the buyer\'s premium issue?',o:[
{l:'BP showing wrong percentage',d:{type:'hub',title:'BP — Wrong percentage',note:'Compare invoice vs screen vs HiBid; verify auction BP + company defaults + HiBid terms. Walkthrough + email template.',steps:'desk-bp-wrongpct',reply:'desk-bp-wrongpct',tag:'Auction (general)',sla:SN}},
{l:'Buyer charge vs traditional BP',d:{type:'hub',title:'BP — Buyer charge vs traditional',note:'Traditional % of hammer vs separate buyer charge lines — same walkthrough, different wording.',steps:'desk-bp-buyercharge',reply:'desk-bp-buyercharge',tag:'Auction (general)',sla:SN}},
{l:'BP changing after receipt is created',d:{type:'hub',title:'BP — After receipt',note:'Usually surcharge, tax, or post-receipt charges — not BP % changing.',steps:'desk-bp-afterreceipt',reply:'desk-bp-afterreceipt',tag:'Auction (general)',sla:SN}},
{l:'Different BP for floor vs online',d:{type:'hub',title:'BP — Floor vs online',note:'Separate internet vs in-room rules; terms must match HiBid.',steps:'desk-bp-flooronline',reply:'desk-bp-flooronline',tag:'Auction (general)',sla:SN}},
{l:'Tax on buyer\'s premium',d:{type:'hub',title:'BP — Tax',note:'Tax tables + tax-on-premium + lot/auction taxable flags.',steps:'desk-bp-tax',reply:'desk-bp-tax',tag:'Tax (sales tax)',sla:SN}},
{l:'Min BP per invoice too high',d:{type:'hub',title:'BP — Min per invoice',note:'Misc → Settings → Invoice → Min Buyer\'s Premium per Invoice.',steps:'desk-bp-mininvoice',reply:'desk-bp-mininvoice',tag:'Auction (general)',sla:SN}},
]},
'desk-net':{q:'What networking symptom?',o:[
{l:'PC not visible / network path',d:{type:'hub',title:'Desktop — Networking (discovery)',note:'Same network, sharing, SMB2, direct UNC path, ping test.',steps:'desk-networking',tag:'Auction Networking',sla:SN}},
{l:'Credential prompt / Error 1208',d:{type:'hub',title:'Desktop — Networking (credentials)',note:'Windows Hello, admin credentials, "specified logon session".',steps:'desk-networking',tag:'Auction Networking',sla:SN}},
{l:'Extended error / SMB / guest access',d:{type:'hub',title:'Desktop — Networking (SMB)',note:'PowerShell Set-SmbClientConfiguration, guest access, registry.',steps:'desk-networking',tag:'Auction Networking',sla:SN}},
]},
myhibid:{q:'What is the MyHiBid issue?',o:[
{l:'Get started with MyHiBid',n:'myhibid-start'},
{l:'Brand your site (logo, company info)',n:'myhibid-branding'},
{l:'Configure site settings',n:'myhibid-settings'},
{l:'Approve / decline bidders',n:'myhibid-bidders-menu'},
{l:'Set privacy & verification',n:'myhibid-privacy-menu'},
{l:'Run & promote an auction',n:'myhibid-auctions'},
{l:'Run a webcast',n:'webcast'},
{l:'Customize auction pages',d:{type:'hub',title:'MyHiBid — Page Edits',note:'Customize HiBid auction pages.',steps:'myhibid-page-edits',reply:'myhibid-page-edits',tag:'HiBid connection',sla:SN}},
{l:'Fix login or account issues',n:'myhibid-login-menu'},
]},

// ── Getting started ────────────────────────────
'myhibid-start':{q:'What getting-started topic?',o:[
{l:'MyHiBid overview (auctioneer portal)',d:{type:'kb',title:'MyHiBid — Overview',note:'my.hibid.com = auctioneer side. Current/Past tabs, Company/Account Settings, Page Edits, Featured.',steps:'myhibid-overview-full',reply:'myhibid-overview-full',url:'972226703',tag:'HiBid connection',sla:SN}},
{l:'Log in / can\'t access my.hibid.com',d:{type:'hub',title:'MyHiBid — Login',note:'my.hibid.com (NOT hibid.com). Use username, not email. Forgot Password → email on file.',steps:'myhibid-login',reply:'myhibid-login',url:'971374726',tag:'Password Reset',sla:SN}},
{l:'Pair AF360 / Desktop to MyHiBid',d:{type:'hub',title:'Adding MyHiBid credentials',note:'AF360 Miscellaneous → Company Details. Legacy: Company Info.',steps:'myhibid-add-af360',reply:'myhibid-add-af360',url:'379682915',tag:'HiBid connection',sla:SN}},
{l:'For Auctioneers — HiBid/MyHiBid guides (KB hub)',d:{type:'kb',title:'Agent KB hub',note:'Internal KB hub for auctioneer-side HiBid guides.',url:'959873044',tag:'HiBid connection',sla:SN}},
]},

// ── Company Info / Branding ────────────────────
'myhibid-branding':{q:'What company-info topic?',o:[
{l:'Company Info (contact, display, invoice footer)',d:{type:'hub',title:'MyHiBid — Company Info',note:'Username → Company Info. Syncs to HiBid + AF.',steps:'myhibid-company-info',reply:'myhibid-company-info',tag:'Company / Company Name',sla:SN}},
{l:'Upload company logo',d:{type:'hub',title:'MyHiBid — Upload Logo',note:'Primary Marketing Logo (registration) vs Site Logo/Banner. Max 250×350.',steps:'myhibid-logo',reply:'myhibid-logo',url:'971932066',tag:'Company / Company Name',sla:SN}},
]},

// ── Company Settings hub ───────────────────────
'myhibid-settings':{q:'Which Company Settings topic?',o:[
{l:'Company Settings (hub)',d:{type:'kb',title:'MyHiBid Company Settings — hub',note:'Messaging, display, notifications, webcast, bidder controls, listing services.',steps:'myhibid-settings-hub',reply:'myhibid-settings-hub',url:'971538793',tag:'HiBid connection',sla:SN}},
{l:'Messaging defaults',d:{type:'hub',title:'MyHiBid — Messaging',note:'No upcoming auctions / bidding closed / registration caption.',steps:'myhibid-messaging',reply:'myhibid-messaging',url:'971538793',tag:'HiBid connection',sla:SN}},
{l:'Registration notifications (email on registration)',d:{type:'hub',title:'MyHiBid — Registration notifications',note:'Default Yes. "Only notify for new bidders" toggle.',steps:'myhibid-bidder-notify',reply:'myhibid-bidder-notify',url:'971637138',tag:'HiBid connection',sla:SN}},
{l:'Listing services (GAG / AuctionGuy / GoToAuction)',d:{type:'hub',title:'MyHiBid — Listing Services',note:'All enabled by default. Uncheck to opt out.',steps:'myhibid-listing',reply:'myhibid-listing',tag:'HiBid connection',sla:SN}},
]},

// ── Bidders menu ──────────────────────────────
'myhibid-bidders-menu':{q:'Which bidder-management topic?',o:[
{l:'Approve / decline bidders',d:{type:'hub',title:'MyHiBid — Bidder management',note:'Approve/Decline from auction bidder list. Notes + scores.',steps:'myhibid-bidders-manage',reply:'myhibid-bidders-manage',tag:'Bidder Status / Registration',sla:SN}},
{l:'Approval / Decline emails',d:{type:'hub',title:'MyHiBid — Approval / Decline emails',note:'Defaults + customization. Single-auction vs all-auctions.',steps:'myhibid-bidder-approve',reply:'myhibid-bidder-approve',url:'972292227',tag:'Auction Email',sla:SN}},
{l:'Bid Permission Controls (per-auction override)',d:{type:'hub',title:'MyHiBid — Bid Permission Controls',note:'Global Bid Permissions = one-off override for permanent bidders.',steps:'myhibid-bid-permissions',reply:'myhibid-bid-permissions',url:'971931989',tag:'Bidder Status / Registration',sla:SN}},
{l:'Why are bids / registrations declined?',d:{type:'kb',title:'Why declined?',note:'CC fail · pending approval · permanent decline · fraud flag.',steps:'myhibid-why-declined',reply:'myhibid-why-declined',url:'971178160',tag:'Bidder Status / Registration',sla:SN}},
{l:'High Bid vs Max Bid (explanation)',d:{type:'kb',title:'High Bid vs Max Bid',note:'High = cumulative winning; Max = proxy max bids.',url:'971637098',tag:'HiBid connection',sla:SN}},
]},

// ── Privacy / verification ────────────────────
'myhibid-privacy-menu':{q:'Which privacy / verification topic?',o:[
{l:'Bidder Privacy (hide bidder info publicly)',d:{type:'hub',title:'MyHiBid — Bidder Privacy',note:'Controls public bidder info visibility.',steps:'myhibid-privacy',reply:'myhibid-privacy',url:'971932047',tag:'HiBid connection',sla:SN}},
{l:'CVV verification + location in chat',d:{type:'hub',title:'MyHiBid — CVV + location',note:'$1 CVV check at registration · location in webcast chat. Both default Yes.',steps:'myhibid-verify-cvv',reply:'myhibid-verify-cvv',url:'972325000',tag:'HiBid connection',sla:SN}},
]},

// ── Auctions ──────────────────────────────────
'myhibid-auctions':{q:'Which auction-management topic?',o:[
{l:'Pause / resume an auction',d:{type:'hub',title:'MyHiBid — Pause/Resume',note:'Rollback window in minutes. Use with caution — affects all bidders.',steps:'myhibid-pause',reply:'myhibid-pause',tag:'Auction (general)',sla:SN}},
{l:'Featured auctions / promotions',d:{type:'hub',title:'MyHiBid — Featured auctions',note:'State $195 · National $995 · Browser. Top of dashboard.',steps:'myhibid-featured',reply:'myhibid-featured',tag:'HiBid connection',sla:SN}},
{l:'Prices realized',d:{type:'hub',title:'Prices realized',note:'AF360 known issue: don\'t re-upload post-close if you have reserves.',steps:'myhibid-prices-realized',reply:'myhibid-prices-realized',url:'308773032',tag:'Auction (general)',sla:SN}},
{l:'Prices realized (Legacy)',d:{type:'hub',title:'Prices realized — Legacy',note:'Separate Legacy handling.',url:'372768875',tag:'AF Legacy',sla:SN}},
]},

// ── Webcast ──────────────────────────────────
webcast:{q:'What is the webcast topic?',o:[
{l:'Webcast setup checklist',d:{type:'hub',title:'MyHiBid — Webcast setup',note:'Canned chat + transparency + hide history + A/V check.',steps:'myhibid-webcast-setup',reply:'myhibid-webcast-setup',tag:'Auction (general)',sla:SN}},
{l:'Canned chat messages (4 max)',d:{type:'hub',title:'MyHiBid — Canned Chat',note:'Pre-written clerk replies. Company Settings → Webcast.',steps:'myhibid-canned-chat',reply:'myhibid-canned-chat',url:'971342143',tag:'Auction Clerking',sla:SN}},
{l:'Hide Webcast Bid History',d:{type:'hub',title:'MyHiBid — Hide Bid History',note:'Default: show. Enable for post-sale privacy.',steps:'myhibid-hide-history',reply:'myhibid-hide-history',url:'971637180',tag:'HiBid connection',sla:SN}},
{l:'Transparency toggles (CVV + location)',d:{type:'hub',title:'MyHiBid — Webcast Transparency',note:'CVV verify + show bidder location in chat.',steps:'myhibid-verify-cvv',reply:'myhibid-verify-cvv',url:'972325000',tag:'HiBid connection',sla:SN}},
{l:'A/V NOT WORKING during live (escalate)',d:{type:'escalate',title:'Escalate — live A/V failure',note:'Time-critical. Auction name/ID + symptom.',steps:'myhibid-webcast-live',reply:'myhibid-webcast-live',url:'141493017',tag:'Auction Clerking',sla:SE,esc:ED}},
{l:'Bids NOT COMING THROUGH during live (escalate)',d:{type:'escalate',title:'Escalate — live bidding failure',note:'Time-critical. Escalate immediately.',steps:'myhibid-webcast-live',reply:'myhibid-webcast-live',url:'141493017',tag:'Auction Clerking',sla:SE,esc:ED}},
{l:'Post-webcast sync (results back to software)',d:{type:'hub',title:'Post-webcast sync',note:'Batch Clerk (AF360) or Download from HiBid (Desktop).',tag:'Auction Settlement',sla:SN}},
]},

// ── Login / account errors ───────────────────
'myhibid-login-menu':{q:'What login / account issue?',o:[
{l:'Can\'t log in / forgot password',d:{type:'hub',title:'MyHiBid — Login',note:'Username not email. Forgot Password link. Escalate if persists.',steps:'myhibid-login',reply:'myhibid-login',tag:'Password Reset',sla:SN}},
{l:'Resubscribe to HiBid emails',d:{type:'hub',title:'Resubscribe to HiBid emails',note:'Bidder or seller resubscribe via admin tool.',steps:'myhibid-resubscribe',reply:'myhibid-resubscribe',url:'401375444',tag:'Auction Email',sla:SN}},
]},
// ── Global Payments (action-first, 7 buckets) ──
gp:{q:'What are you trying to do with Global Payments?',o:[
{l:'Set up Global Payments',n:'gp-setup'},
{l:'Collect payments',n:'gp-collect'},
{l:'Refund a bidder',d:{type:'hub',title:'GP — Refunds',note:'Original payment method only. 5–10 biz days. AF360: amount = total (principal + surcharge).',steps:'gp-refund',tag:'GP Refund',sla:SN}},
{l:'Fix a payment problem',n:'gp-fix'},
{l:'Terminals & card readers',n:'gp-terminals-menu'},
{l:'Talk to GP directly (contact / FAQ)',n:'gp-contact'},
{l:'Other processor (CardConnect, Auth.net, PayPal, Currency Pay)',n:'gpother'},
]},

'gp-setup':{q:'What part of setup?',o:[
{l:'GP overview (routing, who does what)',d:{type:'kb',title:'GP — Overview',note:'Cross-platform processor overview + routing.',steps:'gp-overview',reply:'gp-overview',url:'971604582',tag:'Global Payments',sla:SN}},
{l:'Submit GP Referral (sales)',d:{type:'hub',title:'GP — Referral',note:'Use HiBid Sales Referral form; SNOW is no longer used.',steps:'gp-referral',reply:'gp-referral',url:'531759114',tag:'GP Onboarding',sla:SN}},
{l:'Onboarding pipeline / connect keys',d:{type:'hub',title:'GP — Onboarding',note:'6-stage pipeline. Support handles referral submission + key install.',steps:'gp-onboard',tag:'GP Onboarding',sla:SN}},
{l:'Run a test transaction (verify setup)',d:{type:'hub',title:'GP — Test transaction',note:'8-step test (see AF360 walkthrough).',steps:'af360-gp-test',reply:'af360-gp-test',url:'971342030',tag:'Global Payments',sla:SN}},
{l:'GP Key Integration workflow (agent ref)',d:{type:'kb',title:'GP — Key Integration workflow',url:'401342581',tag:'Global Payments',sla:SN}},
{l:'Partner Support tickets (agent ref)',d:{type:'kb',title:'GP Partner Support Tickets',note:'Internal agent reference for GP tickets.',url:'403898444',tag:'Global Payments',sla:SN}},
{l:'Firearms accounts (special underwriting)',d:{type:'hub',title:'GP — Firearms',note:'Longer onboarding. Route to AE/Payments Specialist.',steps:'gp-firearms',reply:'gp-firearms',url:'48988213',tag:'GP Onboarding',sla:SN}},
]},

'gp-collect':{q:'What collection topic?',o:[
{l:'Batch collection & pay links',d:{type:'hub',title:'GP — Batch collection & pay links',note:'3-step workflow + common issues.',steps:'gp-batch',reply:'gp-batch',tag:'GP Batch',sla:SN}},
{l:'Pay links not working',d:{type:'hub',title:'GP — Pay link troubleshooting',note:'Check spam, confirm email, resend. Expired → reissue.',steps:'gp-batch',reply:'gp-batch',tag:'GP Pay Links',sla:SN}},
]},

'gp-fix':{q:'What payment problem?',o:[
{l:'Errors during processing (Cash Buyer, token, Clerk ID, Merchant ID)',d:{type:'hub',title:'GP — Errors',note:'Cash Buyer, invalid token, Clerk ID, INVLD Merchant ID, etc.',steps:'gp-errors',reply:'gp-error',tag:'GP Error',sla:SN}},
{l:'GP 401 error (auth/key mismatch)',d:{type:'hub',title:'GP 401',note:'Re-verify credentials; restart AF after key install.',url:'336560138',tag:'GP Error',sla:SN}},
{l:'Disputes, chargebacks & fraud prevention',d:{type:'hub',title:'GP — Disputes & Fraud',note:'Handled by GP Corporate Disputes. Fraud vetting + chargeback prevention.',steps:'gp-chargebacks-full',reply:'gp-chargebacks-full',url:'1009549313',tag:'GP Chargeback',sla:SN}},
]},

'gp-terminals-menu':{q:'Which terminal / card reader topic?',o:[
{l:'In-person card terminals (P400, e285)',d:{type:'hub',title:'GP — In-person terminals',note:'Verifone P400/e285 (US AF360). Ingenico Lane 3000 (Canada Desktop).',steps:'gp-terminals-full',reply:'gp-terminals-full',url:'1007353878',tag:'GP Terminal',sla:SN}},
{l:'Card reader integration (AF360, cedevice:: prefix)',d:{type:'hub',title:'GP — Card reader integration',note:'cedevice:: prefix on Device ID. Pre-auction setup.',steps:'af360-card-readers',reply:'af360-card-readers',url:'389251116',tag:'GP Terminal',sla:SN}},
{l:'Canadian terminal integration (Ingenico Lane 3000)',d:{type:'kb',title:'GP — Canadian terminals',note:'Ingenico Lane 3000 + RCM software. CAD currency.',url:'194707463',tag:'GP Terminal',sla:SN}},
]},

'gp-contact':{q:'Contact or reference?',o:[
{l:'GP Contact Info (phone routing)',d:{type:'kb',title:'GP — Contact Info',note:'Tech opt 2 · Billing opt 3.',url:'972292444',tag:'Global Payments',sla:SN}},
{l:'GP FAQ',d:{type:'kb',title:'GP — FAQ',url:'971932364',tag:'Global Payments',sla:SN}},
]},
gpother:{q:'Which processor?',o:[
{l:'CardConnect',d:{type:'hub',title:'CardConnect',url:'1009680386',tag:'CardConnect',sla:SN}},
{l:'Authorize.net',d:{type:'hub',title:'Auth.net',url:'1011318785',tag:'Auth.net',sla:SN}},
{l:'PayPal',d:{type:'hub',title:'PayPal',note:'See PayPal Invoice Status for tracking.',url:'1010368525',tag:'PayPal',sla:SN}},
{l:'Currency Pay',d:{type:'hub',title:'Currency Pay',url:'1010663435',tag:'Currency Pay',sla:SN}},
{l:'Non-integrated',d:{type:'hub',title:'Non-integrated',url:'1009614861',tag:'Payment Other',sla:SN}},
]},

// ── Billing & Subscription (action-first, 5 buckets) ──
billing:{q:'What are you trying to do with billing?',o:[
{l:'Understand your invoice',n:'bill-understand'},
{l:'Pay your invoice',d:{type:'hub',title:'Paying your invoice',note:'CC on file · ACH · check.',steps:'bill-pay-invoice',reply:'bill-pay-invoice',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Change your subscription',n:'bill-change-sub'},
{l:'Dispute a charge',d:{type:'escalate',title:'Escalate — Billing dispute',note:'No promises at Tier 1. Capture invoice IDs + disputed lines.',steps:'bill-dispute',reply:'bill-dispute',url:'141493017',tag:'Invoices (auctioneer)',sla:SE,esc:EB}},
{l:'Account Services & Billing (hub)',d:{type:'kb',title:'Account Services & Billing (hub)',url:'971571203',tag:'Invoices (auctioneer)',sla:SN}},
]},

'bill-understand':{q:'What invoice topic?',o:[
{l:'Account & Billing FAQ',d:{type:'kb',title:'Account & Billing FAQ',note:'Invoices, due dates, ACH, plans, cancellation, refunds.',steps:'bill-faq',reply:'bill-faq',url:'971604601',tag:'Invoices (auctioneer)',sla:SN}},
{l:'HiBid billing metrics explained',d:{type:'kb',title:'HiBid billing metrics',note:'Registrations · CC Auth · Unique Bids · High/Max Bid.',steps:'bill-metrics',reply:'bill-metrics',url:'971538812',tag:'Invoices (auctioneer)',sla:SN}},
{l:'Unique Bid Fees (what they are)',d:{type:'kb',title:'Unique Bid Fees',note:'$0.25/unique bid. Cap $150/auction (eff. May 4, 2026).',steps:'bill-unique-fee',reply:'bill-unique-fee',url:'971538812',tag:'Invoices (auctioneer)',sla:SN}},
{l:'HiBid Fee Update — May 2026',d:{type:'kb',title:'HiBid Fee Update — May 2026',note:'Event topic. Effective May 4, 2026. Unique Bid Fee cap raised $75 → $150.',steps:'bill-fee-update',reply:'bill-fee-update',tag:'HiBid Fee Update - May 2026',sla:SN},ev:true},
{l:'Cloud storage fees (what they are)',d:{type:'kb',title:'Cloud storage fees',note:'Per-GB usage over quota. Reduce by offloading.',steps:'bill-storage-fees',reply:'bill-storage-fees',url:'310116365',tag:'Auction Flex Pricing',sla:SN}},
{l:'Legacy/Cloud pricing reference',d:{type:'kb',title:'AF Legacy/Cloud Pricing',url:'372670494',tag:'Auction Flex Pricing',sla:SN}},
]},

'bill-change-sub':{q:'What subscription change?',o:[
{l:'Update company details / subscription level',d:{type:'hub',title:'Update subscription',note:'Route to Account Services. Capture plan + desired plan + reason.',steps:'bill-subscription',reply:'bill-subscription',url:'971636865',tag:'Subscription / cancel account',sla:SN}},
{l:'Pause or cancel subscription',d:{type:'escalate',title:'Pause / cancel (Account Services)',note:'24-hr SLA. No promises at Tier 1.',steps:'bill-pause',reply:'bill-pause',url:'384663572',tag:'Subscription / cancel account',sla:SE,esc:EB}},
{l:'Cancellation process (agent flow)',d:{type:'kb',title:'Cancellation process',note:'Account Services workflow.',url:'774209539',tag:'Subscription / cancel account',sla:SN}},
{l:'AF Cancellations — ticket handling',d:{type:'kb',title:'AF Cancellations — ticket handling',url:'402128902',tag:'Subscription / cancel account',sla:SN}},
{l:'Upgrade or add-on (route to AE)',d:{type:'escalate',title:'Route to Account Services / AE',url:'141493017',tag:'Sales Support',sla:SE,esc:EB}},
]},
errors:{q:'Which platform?',o:[
{l:'AF360',n:'err360'},
{l:'Desktop',n:'errdesk'},
{l:'MyHiBid / HiBid',n:'errmyh'},
{l:'Global Payments',d:{type:'hub',title:'GP — Errors',steps:'gp-errors',tag:'GP Error',sla:SN}},
{l:'Not sure',d:{type:'hub',title:'Error Directory',url:'959086630',tag:'Error',sla:SN}},
]},
err360:{q:'Which AF360 error?',o:[
{l:'Upload stuck / XML upload error',d:{type:'hub',title:'AF360 — Upload stuck',note:'Utilities: Auction ID → "Auction Stuck While Uploading" → Run.',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Auction upload to HiBid',sla:SN}},
{l:'Batch clerking stuck',d:{type:'hub',title:'AF360 — Clerk stuck',note:'Utilities: "Batch Clerking Stuck".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Auction Clerking',sla:SN}},
{l:'Spinning lots',d:{type:'hub',title:'AF360 — Spinning lots',note:'Data shifted. Check Lot Performance Report; usually unrecoverable.',steps:'af360-spinning',url:'348192858',tag:'Auction Flex 360',sla:SN}},
{l:'Batch CC stuck',d:{type:'hub',title:'AF360 — CC batch stuck',note:'Utilities: "Batch Process CC Cancel Reset".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Global Payments',sla:SN}},
{l:'Invoice send stuck',d:{type:'hub',title:'AF360 — Invoice send stuck',note:'Utilities: "Clear Stuck Cancel Batch Invoice Send".',steps:'af360-utils-detail',reply:'af360-utils',url:'88998037',tag:'Invoices (auctioneer)',sla:SN}},
{l:'GP error (card/token/merchant)',d:{type:'hub',title:'GP — AF360 errors',note:'Cash Buyer, invalid token, Clerk ID length, INVLD Merchant ID.',steps:'gp-errors',reply:'gp-error',url:'971604582',tag:'GP Error',sla:SN}},
{l:'GP 401 error',d:{type:'hub',title:'GP 401',note:'Auth/key mismatch — see Error Directory / confirm keys.',url:'336560138',tag:'GP Error',sla:SN}},
{l:'Changes not saving on Pre-Auction → Details',d:{type:'hub',title:'AF360 — Changes not saved',note:'Known issue tracked in AF3 space.',url:'132153673',tag:'Auction Flex 360',sla:SN}},
{l:'Other — search Error Directory',d:{type:'hub',title:'Error Directory',url:'959086630',tag:'Error',sla:SN}},
]},
errdesk:{q:'Which Desktop error?',o:[
{l:'Error 1730 (access rights)',d:{type:'kb',title:'Error 1730',note:'Windows update. Cloud not affected. Recommend cloud migration.',steps:'error-1730',reply:'error-1730',tag:'1730 Error',sla:SN},ev:true},
{l:'Chillkat error',d:{type:'hub',title:'Chillkat error',note:'Local install: backup → uninstall AF + Nova → rename folder → reinstall → copy data back.',steps:'desk-chillkat',tag:'AF Legacy',sla:SN}},
{l:'Numeric overflow',d:{type:'hub',title:'Numeric overflow',note:'Bid card number too long in auto-clerk. Shorten to fix.',steps:'desk-overflow',tag:'AF Legacy',sla:SN}},
{l:'File access denied',d:{type:'hub',title:'File access denied',note:'Temp file deletion blocked — usually OneDrive or antivirus.',steps:'desk-fileaccess',tag:'AF Legacy',sla:SN}},
{l:'Index mismatch',d:{type:'hub',title:'Index mismatch',note:'BACKUP FIRST. Delete .cdx files for affected table. Run Verify 3x.',steps:'desk-index',tag:'AF Legacy',sla:SN}},
{l:'Record out of range',d:{type:'hub',title:'Record out of range',note:'BACKUP FIRST. Delete .DEF + .CDX for affected table. Run Verify 3x.',steps:'desk-outofrange',tag:'AF Legacy',sla:SN}},
{l:'Invalid flag',d:{type:'hub',title:'Invalid flag',url:'382894190',tag:'AF Legacy',sla:SN}},
{l:'GP error',d:{type:'hub',title:'GP — Desktop errors',steps:'gp-errors',tag:'Global Payments',sla:SN}},
{l:'Networking',d:{type:'hub',title:'Desktop — Networking errors',note:'Full troubleshooting: ping test, network sharing, SMB, credential prompts, extended errors, guest access.',steps:'desk-networking',tag:'Auction Networking',sla:SN}},
{l:'Error 220 / Handshake',d:{type:'hub',title:'Error 220',note:'Occurs during checkout. See Error Directory.',url:'310312970',tag:'AF Legacy',sla:SN}},
{l:'Other',d:{type:'hub',title:'Error Directory',url:'959086630',tag:'AF Legacy',sla:SN}},
]},
errmyh:{q:'MyHiBid error?',o:[
{l:'Can\'t log in',d:{type:'hub',title:'MyHiBid — Login',note:'Forgot Password. Seller username, not email. If persistent, escalate.',tag:'MyHiBid Login',sla:SN}},
{l:'Auction not appearing',d:{type:'hub',title:'Auction not visible',note:'Verify uploaded, check date window, check my.hibid.com. If showing but not on HiBid, escalate.',tag:'MyHiBid Auction',sla:SN}},
{l:'Bidding errors',d:{type:'escalate',title:'Escalate — bidding issue',note:'Get auction ID, error details, screenshots.',url:'141493017',tag:'HiBid Bidding',sla:SE,esc:ED}},
{l:'Other',d:{type:'hub',title:'Error Directory',url:'959086630',tag:'MyHiBid Error',sla:SN}},
]},
// ── Cloud (action-first, 5 buckets) ──
cloud:{q:'What are you trying to do with Cloud?',o:[
{l:'Move to Cloud',n:'cloud-move'},
{l:'Use Cloud day-to-day',n:'cloud-use'},
{l:'Manage storage',n:'cloud-storage-menu'},
{l:'Leave Cloud or export',n:'cloud-leave'},
{l:'Fix a Cloud issue',n:'cloud-fix'},
]},

'cloud-move':{q:'What move topic?',o:[
{l:'Cloud overview (what it is, what\'s limited)',d:{type:'kb',title:'AF Cloud — Overview',note:'Hosted AF Desktop. Included in plan. RF modems / MSR / 2D scanner / Batch Resizer NOT supported.',steps:'cloud-overview',reply:'cloud-overview',url:'971538871',tag:'AF Cloud',sla:SN}},
{l:'Move Desktop → Cloud (migration)',d:{type:'hub',title:'Move Desktop → Cloud',note:'Schedule with Support; AF team copies data.',steps:'cloud-migrate',reply:'cloud-migrate',url:'352256140',tag:'AF Cloud',sla:SN}},
]},

'cloud-use':{q:'What day-to-day topic?',o:[
{l:'Cloud client download links',d:{type:'kb',title:'Cloud client downloads',note:'Windows/Mac installers.',steps:'cloud-download',reply:'cloud-download',url:'259293197',tag:'AF Cloud',sla:SN}},
{l:'Create mobile users for Cloud',d:{type:'hub',title:'Cloud mobile users',note:'Multiple-device or on-the-go access.',steps:'cloud-mobile-users',reply:'cloud-mobile-users',url:'374800519',tag:'AF Cloud',sla:SN}},
{l:'Turn on thumbnails in Cloud',d:{type:'hub',title:'Cloud thumbnails',note:'AF Cloud → View Options.',steps:'cloud-thumbnails',reply:'cloud-thumbnails',url:'352289019',tag:'AF Cloud',sla:SN}},
]},

'cloud-storage-menu':{q:'What storage topic?',o:[
{l:'Cloud Data Storage (explanation)',d:{type:'kb',title:'Cloud Data Storage',note:'What\'s stored + storage fees.',steps:'cloud-storage',reply:'cloud-storage',url:'972750876',tag:'AF Cloud',sla:SN}},
{l:'Cloud storage fees (billing)',d:{type:'kb',title:'Cloud storage fees',note:'Per-GB over quota. Escalate disputes to Billing.',steps:'cloud-storage-fees',reply:'cloud-storage-fees',url:'310116365',tag:'Auction Flex Pricing',sla:SN}},
{l:'Free up Cloud storage',d:{type:'hub',title:'Free up Cloud storage',note:'Export old auctions → delete from Cloud.',steps:'cloud-free-space',reply:'cloud-free-space',url:'336527368',tag:'AF Cloud',sla:SN}},
{l:'Transfer images local → Cloud',d:{type:'hub',title:'Transfer images to Cloud',note:'Check storage usage first; no Batch Image Resizer in Cloud.',steps:'cloud-images',reply:'cloud-images',url:'381648931',tag:'AF Cloud',sla:SN}},
]},

'cloud-leave':{q:'What export / offboarding topic?',o:[
{l:'Export catalog (Cloud → Desktop)',d:{type:'hub',title:'Export Cloud → Desktop',note:'Offload to local. Verify before deleting Cloud data.',steps:'cloud-export',reply:'cloud-export',url:'320995422',tag:'AF Cloud',sla:SN}},
{l:'Cloud offboarding / cancel',d:{type:'escalate',title:'Cloud offboarding (Account Services)',note:'Final data export + close instance.',steps:'cloud-offboard',reply:'cloud-offboard',url:'309755949',tag:'Subscription / cancel account',sla:SE,esc:EB}},
]},

'cloud-fix':{q:'What Cloud issue?',o:[
{l:'Troubleshoot hardware in Cloud',d:{type:'kb',title:'Hardware in Cloud — troubleshooting',note:'Unsupported: RF modems, MSR, 2D DL scanner, Batch Resizer.',steps:'hw-cloud-trouble',reply:'hw-cloud-trouble',url:'972750957',tag:'AF Cloud',sla:SN}},
{l:'Restart / user mgmt (escalate — Platform Support)',d:{type:'escalate',title:'Platform Support ticket',note:'SLA: 15 min response, 45 min close.',steps:'cloud-restart',reply:'cloud-restart',url:'141493017',tag:'AF Cloud',sla:SE,esc:ED}},
{l:'Restart AF Legacy / Cloud',d:{type:'hub',title:'Restart AF Legacy/Cloud',note:'Local = close+reopen. Cloud = Platform ticket.',steps:'cloud-restart-legacy',reply:'cloud-restart-legacy',url:'371655217',tag:'AF Cloud',sla:SN}},
]},

// ── Upgrade (action-first, 5 buckets) ──
upgrade:{q:'What kind of upgrade?',o:[
{l:'Switch platforms',n:'upg-switch'},
{l:'Trial → full (AF360)',d:{type:'hub',title:'AF360 trial → full',note:'Pairing + Company setup + GP.',steps:'upg-af360-trial',reply:'upg-af360-trial',tag:'Auction Flex 360',sla:SN}},
{l:'Version upgrade',n:'upg-version'},
{l:'Failed upgrade',n:'upg-fail'},
{l:'General upgrade (route to AE)',d:{type:'escalate',title:'Account Services / AE',url:'141493017',tag:'Sales Support',sla:SE,esc:EB}},
]},

'upg-switch':{q:'Switch to what?',o:[
{l:'Desktop → Cloud (migration)',d:{type:'hub',title:'Desktop → Cloud',note:'Free, included. Schedule with Support.',steps:'upg-d2cloud',reply:'upg-d2cloud',url:'352256140',tag:'AF Cloud',sla:SN}},
{l:'Moving from Desktop to Cloud (article)',d:{type:'kb',title:'Moving from Desktop to Cloud',note:'Official article.',url:'972750895',tag:'AF Cloud',sla:SN}},
{l:'Desktop → AF360 (platform switch)',d:{type:'hub',title:'Desktop → AF360',note:'Route to AE — different parity and pricing.',steps:'upg-d2af360',reply:'upg-d2af360',url:'378208326',tag:'Sales Support',sla:SN}},
]},

'upg-version':{q:'Which version?',o:[
{l:'Upgrade to AF v10',d:{type:'hub',title:'Upgrade to AF v10.0',note:'Back up first. All users signed out. Primary PC.',steps:'upg-v10',reply:'upg-v10',url:'878313493',tag:'AF Legacy',sla:SN}},
{l:'v10 upgrade workflow (agent ref)',d:{type:'kb',title:'v10 upgrade workflow',note:'Internal workflow checklist.',steps:'upg-v10-workflow',reply:'upg-v10-workflow',url:'840171579',tag:'AF Legacy',sla:SN}},
{l:'9.2x and higher upgrade',d:{type:'hub',title:'9.2x and higher upgrade',note:'Different prereqs than pre-9.2.',steps:'upg-9x',reply:'upg-9x',url:'404095059',tag:'AF Legacy',sla:SN}},
]},

'upg-fail':{q:'Failed upgrade — what stage?',o:[
{l:'Failed upgrade — troubleshooting',d:{type:'hub',title:'Failed upgrade tips',note:'Event Viewer · disk · antivirus · restore from backup.',steps:'upg-v10-fail',reply:'upg-v10-fail',url:'463536129',tag:'AF Legacy',sla:SN}},
{l:'Fix a failed upgrade (restore from backup)',d:{type:'hub',title:'Fix failed upgrade',note:'Restore from pre-upgrade backup.',steps:'upg-v10-fail',reply:'upg-v10-fail',url:'449544232',tag:'AF Legacy',sla:SN}},
]},

// ── Hardware (Desktop-oriented) ──────────────
hardware:{q:'What hardware topic?',o:[
{l:'Hardware overview (what\'s supported)',d:{type:'kb',title:'AF Hardware Guide',note:'Most Desktop-only. NOT supported on AF360 or Cloud.',steps:'hw-guide',reply:'hw-guide',url:'972750915',tag:'Auction Networking',sla:SN}},
{l:'RF Modems',n:'hw-rf-menu'},
{l:'Fix a label printer (Dymo / Brother)',d:{type:'hub',title:'Printer troubleshooting',note:'Supported: Dymo 400-450, 500-550 Turbo, 4XL. Model-specific drivers.',steps:'hw-printer-full',reply:'hw-printer-full',tag:'Auction Networking',sla:SN}},
{l:'Set up the 2D barcode scanner',d:{type:'hub',title:'2D Barcode Scanner',note:'Honeywell 7680GSR2USB1EZN. AF-supplied only. Desktop only.',steps:'hw-scanner-full',reply:'hw-scanner-full',tag:'Auction Networking',sla:SN}},
{l:'Magnetic Stripe Reader (MSR)',d:{type:'hub',title:'MSR (Magnetic Stripe Reader)',note:'Older processors only. NOT for GP or AF360.',steps:'hw-msr-full',reply:'hw-msr-full',tag:'Auction Networking',sla:SN}},
{l:'Set up a GP card reader',d:{type:'hub',title:'GP Card Readers',note:'Verifone P400 Plus / e285 (US AF360). cedevice:: prefix required.',steps:'hw-gp-readers',reply:'hw-gp-readers',url:'971604189',tag:'GP Terminal',sla:SN}},
{l:'GP card reader integration (older article)',d:{type:'kb',title:'GP Card Reader Integration',note:'Older integration reference.',url:'389251116',tag:'GP Terminal',sla:SN}},
{l:'Troubleshoot hardware in AF Cloud',d:{type:'kb',title:'Hardware in AF Cloud',note:'Unsupported list + workarounds.',steps:'hw-cloud-trouble',reply:'hw-cloud-trouble',url:'972750957',tag:'AF Cloud',sla:SN}},
{l:'Hardware — Desktop hub (KB)',d:{type:'kb',title:'Hardware — Desktop hub',url:'971932105',tag:'Auction Networking',sla:SN}},
{l:'Hardware support policy',d:{type:'kb',title:'AF Desktop Hardware Support Policy',url:'476053528',tag:'Auction Networking',sla:SN}},
]},

'hw-rf-menu':{q:'Which RF Modem topic?',o:[
{l:'RF Modems — overview & setup',d:{type:'hub',title:'RF Modems — overview & setup',note:'Pre-programmed pairs. USB-A. 115200 baud. Lights.',steps:'hw-rf-overview',reply:'hw-rf-overview',url:'352026688',tag:'Auction Networking',sla:SN}},
{l:'Troubleshoot RF Modems',d:{type:'hub',title:'RF Modem troubleshooting',note:'COM, baud, USB, cords, antennas, environment.',steps:'hw-rf-troubleshoot',reply:'hw-rf-troubleshoot',url:'972718137',tag:'Auction Networking',sla:SN}},
{l:'Ghost COM ports (>12)',d:{type:'hub',title:'RF Modem — Ghost COM ports',note:'Delete hidden devices → restart.',steps:'hw-rf-ghost',reply:'hw-rf-ghost',tag:'Auction Networking',sla:SN}},
{l:'RFM Driver Installation Error',d:{type:'hub',title:'RFM Driver Install Error',note:'Install Drivers in RF software; try another USB.',steps:'hw-rfm-driver',reply:'hw-rfm-driver',url:'352059454',tag:'Auction Networking',sla:SN}},
{l:'Program RF Modems — newer process',d:{type:'hub',title:'Program RF Modems (newer)',note:'T1/T2, V1/V2, U1/U2, X1/X2 etc.',steps:'hw-rf-program-new',reply:'hw-rf-program-new',url:'533102666',tag:'Auction Networking',sla:SN}},
{l:'Program RF Modems — older process',d:{type:'hub',title:'Program RF Modems (older)',note:'Pre-labeled-pair era.',steps:'hw-rf-program-old',reply:'hw-rf-program-old',url:'529399837',tag:'Auction Networking',sla:SN}},
{l:'RF Modem accessories (cables, antennas, mounts)',d:{type:'hub',title:'RF Modem accessories',note:'JA10/JA20 · 2-foot antennas · MA20 · magnetic mount.',steps:'hw-rf-accessories',reply:'hw-rf-accessories',tag:'Auction Networking',sla:SN}},
{l:'Troubleshoot RF Modems (older KB)',d:{type:'kb',title:'Troubleshoot RF Modems (older KB)',url:'353534008',tag:'Auction Networking',sla:SN}},
]},
};
