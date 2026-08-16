// ── Confluence page tree for each role ──
// Each node: { title, id (Confluence page ID), children? [] }

const TREE = {
    Sales: {
      icon: "💼",
      color: "#0054A6",
      space: "Sales",
      desc: "Sales playbooks, product knowledge, processes, training & team info.",
      topics: [
        {
          title: "Sales Playbook",
          id: "105480211",
          children: [
            { title: "Industrial & Construction (I&C) Playbook", id: "936312835" },
            { title: "Arts & Antiques (A&A) Playbook", id: "935723015" },
            { title: "Consumer Goods & Liquidation (CG&L) Playbook", id: "936542209" },
            { title: "Global Payments Pitch Scripts", id: "937361422" },
            { title: "Advertising Playbook", id: "390824065" },
            { title: "Demo Playbook", id: "945094936" },
          ],
        },
        {
          title: "Product Knowledge",
          id: "348684519",
          children: [
            { title: "New Releases", id: "985333779" },
            { title: "AFX Beta", id: "936640519" },
            { title: "Auction Flex Desktop", id: "349306884" },
            { title: "Auction Flex 360 (AF360)", id: "349175877" },
            { title: "HiBid", id: "349306893" },
            { title: "Global Payments", id: "349208697" },
            { title: "Voice Of Customer", id: "349503730" },
          ],
        },
        {
          title: "Processes & SLAs",
          id: "927957007",
          children: [
            { title: "Account & Seller Operations", id: "928612405" },
            { title: "Lead Management", id: "929071149" },
            { title: "Internal Operations", id: "929234972" },
            { title: "Event & Tradeshow Planning", id: "112590971" },
            { title: "Policies & Procedures", id: "39583783" },
          ],
        },
        {
          title: "Sales Team",
          id: "928710669",
          children: [
            { title: "Weekly Sales Journals", id: "501350452" },
            { title: "Team Roster", id: "118620452" },
            { title: "Sales Role Definitions", id: "927858721" },
            { title: "Post Trip Reports", id: "133857444" },
          ],
        },
        { title: "Sales Training Series", id: "945062130" },
        { title: "Sales HR Policies", id: "92274768" },
        { title: "Onboarding Schedule", id: "116097374" },
        { title: "What to Do When:", id: "281673769" },
      ],
    },
  
    Success: {
      icon: "🚀",
      color: "#0ea5e9",
      space: "Sales",
      desc: "Customer Success onboarding, playbooks, first auction support & special projects.",
      topics: [
        { title: "Customer Success Team", id: "953974786" },
        { title: "CS Onboarding & Training", id: "995295437" },
        {
          title: "CS Playbooks",
          id: "999096466",
          children: [
            { title: "Message Comes Into the Inbox", id: "999260272" },
            { title: "New Customer Assigned to Me", id: "999489570" },
            { title: "Customer's First Auction Is Coming Up", id: "999096517" },
            { title: "Something Goes Wrong", id: "999260295" },
            { title: "Special Project Kicked Off", id: "999227530" },
          ],
        },
      ],
    },
  
    Support: {
      icon: "🛟",
      color: "#10b981",
      space: "Support",
      desc: "Knowledge base, troubleshooting, agent tools, bidder & auctioneer support docs.",
      topics: [
        {
          title: "Knowledge Base - Bidders",
          id: "959316010",
          children: [
            { title: "Manage Your HiBid Account", id: "960495635" },
            { title: "Invoices & Payments", id: "958562336" },
            { title: "Auction Participation", id: "959840291" },
            { title: "Other Help", id: "971538483" },
            { title: "Registering for Auctions", id: "971604626" },
            { title: "Pickup & Shipping", id: "971506396" },
          ],
        },
        {
          title: "Knowledge Base - Auctioneers",
          id: "959053836",
          children: [
            { title: "AF360 Guides", id: "959610917" },
            { title: "AF Desktop Guides", id: "960462853" },
            { title: "HiBid / MyHiBid Guides", id: "959873044" },
            { title: "Global Payments", id: "959643663" },
            { title: "FAQs", id: "959610924" },
            { title: "Vanity Domain", id: "371523735" },
          ],
        },
        {
          title: "Global Payments (Support)",
          id: "49348648",
          children: [
            { title: "Overview & How It Works", id: "1009123333" },
            { title: "Onboarding & Setup", id: "1008599054" },
            { title: "Batch Collection & Pay Links", id: "1008599061" },
            { title: "In-Person Card Terminals", id: "1007353878" },
            { title: "Refunds", id: "190185519" },
            { title: "Chargebacks & Fraud Prevention", id: "1009549313" },
            { title: "GP & Firearms", id: "48988213" },
            { title: "Troubleshooting/Common Errors", id: "190152770" },
          ],
        },
        {
          title: "Internal Support Tools",
          id: "971374661",
          children: [
            { title: "Support Tool Kit", id: "349798647" },
            { title: "Intercom", id: "189333656" },
            { title: "TeamViewer", id: "338133003" },
          ],
        },
        { title: "Customer Onboarding Process", id: "65634367" },
        { title: "Support Role Definitions", id: "1016922177" },
      ],
    },
  };
  
  export default TREE;