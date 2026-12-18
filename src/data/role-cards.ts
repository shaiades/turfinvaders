// Tidal Role Cards — the full career ladder for both tracks, transcribed from
// the owner's "Tidal Role Cards" decks (sales + CD, Dec 2026). Content is the
// single source of truth for the Role Cards screen; numbers here are DISPLAY
// copy — the pay ENGINE's numbers live in src/lib/pay.ts and the payroll edge
// functions, and must be changed there when the plan changes, not here.
//
// Track theming follows the app's factions: the CD ladder fights in Turf
// Invaders pink/cyan, the sales ladder in Close Kombat red/gold.

export type RoleTrack = "cd" | "sales";

export type RoleKpi = {
  /** Big display value, e.g. "8+", "$150K", "50%+" */
  value: string;
  label: string;
  sub?: string;
};

export type RoleResponsibility = {
  title: string;
  detail?: string;
};

export type RolePayTier = {
  value: string;
  label: string;
  sub?: string;
};

export type RoleCardDef = {
  id: string;
  track: RoleTrack;
  /** 0 = rookie. Order within the track's ladder. */
  level: number;
  levelLabel: string;
  title: string;
  shortTitle: string;
  tagline: string;
  reportsTo: string;
  leads?: string;
  expectation: string;
  kpis: RoleKpi[];
  /** "Energy is the job" blurb */
  energy: string;
  responsibilities: RoleResponsibility[];
  pay: {
    headline: string;
    tiers: RolePayTier[];
    math?: string[];
    fine?: string;
  };
  /** "The governor: how you keep the seat" — the 3-strike ladder */
  governor: { intro?: string; steps: string[] };
  nextLevel?: {
    title: string;
    pays: string;
    typicalTime: string;
    signOff: string;
    requirements: string[];
    note?: string;
  };
};

export const TRACK_LABEL: Record<RoleTrack, string> = {
  cd: "Customer Development",
  sales: "Sales",
};

export const ROLE_CARDS: RoleCardDef[] = [
  // ──────────────────────────────── CD TRACK ────────────────────────────────
  {
    id: "cd-rookie",
    track: "cd",
    level: 0,
    levelLabel: "Quick Start",
    title: "Customer Development Rookie",
    shortTitle: "CD Rookie",
    tagline: "Ten shifts to prove you belong on the door.",
    reportsTo: "Your CD mentor. Trained shoulder to shoulder by your CDR team lead.",
    expectation: "10 confirmed leads by your 10th shift",
    kpis: [
      { value: "10", label: "Confirmed leads", sub: "by shift 10 (two weeks)" },
      { value: "3", label: "Sits", sub: "by shift 10 (two weeks)" },
      { value: "5", label: "Confirmed a week", sub: "the pace that gets you promoted" },
    ],
    energy:
      "Bring it to every door. Ready at 10 a.m. sharp, music up, pitch at volume 8. Hunger beats experience.",
    responsibilities: [
      {
        title: "Own the script.",
        detail: "Word for word until it's yours, then make it sound like you.",
      },
      {
        title: "Do the homework.",
        detail: "Every assignment finished before your next shift. Pros prepare.",
      },
      {
        title: "Speak damage fluently.",
        detail: "Spot it, name it, and explain it so any homeowner gets it in ten seconds.",
      },
      {
        title: "Master objections.",
        detail: "Empathy, back to the damage, close. Every answer ends with a two-option question.",
      },
      { title: "Finish the Film Room.", detail: "Every video and every article in the Film Room." },
      {
        title: "Learn the machine.",
        detail:
          "Our systems and our process, starting with Turf Invaders. Every door marked, every shift.",
      },
      {
        title: "Know your numbers.",
        detail:
          "Review your activity with your mentor in Turf Invaders. Read your lead count and sit rate, train on what you see, and get sharper every shift.",
      },
    ],
    pay: {
      headline: "Paid like a CDR from day one — points set your rate.",
      tiers: [
        { value: "$18/hr", label: "+ 1%", sub: "0–3 points a week" },
        { value: "$28/hr", label: "+ 2%", sub: "4–7 points a week" },
        { value: "$35/hr", label: "+ 2%", sub: "8+ points a week" },
      ],
      fine: "A sale is 2 points; a pitched sit that didn't sell is 1 (+1 if it sells later).",
    },
    governor: {
      steps: [
        "Win your Quick Start: 10 confirmed leads and 3 sits in your first 10 shifts.",
        "Keep the pace: 5 confirmed a week is the promotion pace.",
        "Miss it, and we part ways. The seat is earned.",
      ],
    },
    nextLevel: {
      title: "Customer Development Representative",
      pays: "The CDR plan: $18–$35/hr + 1–2% of what your leads sell",
      typicalTime: "10 shifts (two weeks)",
      signOff: "Mentor",
      requirements: ["10 confirmed leads by shift 10", "3 sits by shift 10"],
      note: "10 confirmed leads and 3 sits by shift 10, and the seat is yours.",
    },
  },
  {
    id: "cd-rep",
    track: "cd",
    level: 1,
    levelLabel: "Level 1",
    title: "Customer Development Representative",
    shortTitle: "CD Rep",
    tagline: "Every Tidal job starts with you: you find the homeowner who needs us.",
    reportsTo: "Customer development mentor.",
    expectation: "8 qualified, confirmed leads every week",
    kpis: [
      { value: "4+", label: "Sits a week", sub: "every week" },
      { value: "5 of 6", label: "Shifts worked", sub: "every week" },
      { value: "$150K", label: "Net sales a month", sub: "from the leads you set" },
      { value: "50%+", label: "Sit rate", sub: "your leads that sit" },
    ],
    energy:
      "Bring it to every door. Ready at 10 a.m. sharp, music up, pitch at volume 8. Nobody buys from a tired knocker.",
    responsibilities: [
      { title: "Work 5 of our 6 shifts.", detail: "Monday to Friday 10 to 6, Saturday 10 to 5." },
      {
        title: "Be at the 10 a.m. meeting, awake and fired up.",
        detail:
          "Bring positive energy and take notes. Review your lead results with your mentor to get better every day.",
      },
      {
        title: "Role play every day, in the meeting and in the van.",
        detail: "Have fun with it. Get one step sharper than yesterday.",
      },
      {
        title: "Knock 100 doors a day, and mark every one in Turf Invaders.",
        detail: "Every knock, every answer, every lead.",
      },
      {
        title: "Take pride in every lead you set.",
        detail:
          "Ask the hard questions. Both owners, a real need, a set day and time, and notes that sell the lead.",
      },
      {
        title: "Show up ready, and keep every door true.",
        detail: "Company uniform, clipboard, sales slicks and a fully charged phone, every shift.",
      },
      {
        title: "Clock in and out, for work and lunch.",
        detail: "Every shift and every lunch break, on time.",
      },
    ],
    pay: {
      headline: "Points set your rate and your commission.",
      tiers: [
        { value: "$18/hr", label: "+ 1%", sub: "0–3 points a week" },
        { value: "$28/hr", label: "+ 2%", sub: "4–7 points a week" },
        { value: "$35/hr", label: "+ 2%", sub: "8+ points a week" },
      ],
      math: [
        "A sale is 2 points; a pitched sit that didn't sell is 1 (+1 if it sells later).",
        "At your $150K target: 36.5 hrs a week at $28 ≈ $4,430 a month, plus $3,000 commission = $7,430.",
        "Every extra $10K your leads sell adds $200.",
      ],
      fine: "Paydays the 5th and 20th. Commission pays the next payday after the 5-day window. A sale that doesn't go forward comes off your next check.",
    },
    governor: {
      steps: [
        "Stay above the line: 4 confirmed leads a week. Week one under: Coach.",
        "Week two under: the Comeback Plan.",
        "Week three under: you lose the seat. There is no week four.",
      ],
    },
    nextLevel: {
      title: "CDR Team Lead",
      pays: "The CDR plan with a $25/hr floor",
      typicalTime: "4 to 7 months",
      signOff: "Manager or owners",
      requirements: [
        "8+ confirmed leads a week in 9 of 12 weeks",
        "50%+ of your leads sit",
        "1 recruit who passes Quick Start",
      ],
      note: "Recruit your friends: $250 on each of their first 10 sales — $2,500 a recruit.",
    },
  },
  {
    id: "cd-team-lead",
    track: "cd",
    level: 2,
    levelLabel: "Level 2",
    title: "Customer Development Rep Team Lead",
    shortTitle: "CDR Team Lead",
    tagline: "A mentor in training: you knock, you teach, and you learn to run a van.",
    reportsTo: "Customer development mentor.",
    leads: "1–2 rookies",
    expectation: "8 of your own confirmed leads every week",
    kpis: [
      { value: "4+", label: "Sits a week", sub: "from your own leads" },
      { value: "1–2", label: "Rookies", sub: "through the 14-day Quick Start" },
      { value: "1", label: "Day driving the van", sub: "every week, on your mentor's day off" },
      { value: "50%+", label: "Sit rate", sub: "your own leads" },
    ],
    energy: "Be the spark in the van. First one out, loudest on the street, last one to quit.",
    responsibilities: [
      { title: "Get your own leads.", detail: "8 confirmed a week. You lead from the doors." },
      {
        title: "Walk your rookies through their Quick Start.",
        detail:
          "Show them how it's done and point out the damage. Then let them knock and coach one thing at a time.",
      },
      {
        title: "Drive the van one day a week.",
        detail: "On your mentor's day off: right turf, full shift, the van clock.",
      },
      {
        title: "Train the ride you drive.",
        detail: "Role play on the way out. Review the day on the way home.",
      },
      {
        title: "Learn the mentor's job.",
        detail: "Sit in on his 1-on-1s and the morning training.",
      },
      {
        title: "Hold the standard.",
        detail:
          "On time and in uniform, clipboard and slicks in hand. Active in every meeting, ready for the day, every day.",
      },
      {
        title: "Be the one they look up to.",
        detail:
          "Hit your numbers, offer to help train, stay positive and shut down negativity. Bring the team role plays, books and podcasts.",
      },
    ],
    pay: {
      headline: "Paid like every CDR, with a $25 floor. This seat is where you prove you can lead.",
      tiers: [
        { value: "$25/hr", label: "+ 1%", sub: "0–3 points a week" },
        { value: "$30/hr", label: "+ 2%", sub: "4–7 points a week" },
        { value: "$35/hr", label: "+ 2%", sub: "8+ points a week" },
      ],
      math: [
        "The real raise comes next: a mentor makes $72,500 a year plus the van override — about $16,300 a month at $1.05M.",
      ],
      fine: "Paydays the 5th and 20th. Same commission plan as a CDR: 1–2% of what your leads sell.",
    },
    governor: {
      intro: "If you fall short — results on the floor move it faster:",
      steps: [
        "Month 1: Coach.",
        "Month 2: the Comeback Plan.",
        "Month 3: back to rep, at rep pay.",
      ],
    },
    nextLevel: {
      title: "Customer Development Mentor",
      pays: "$72,500 + 2% on your leads + van override",
      typicalTime: "4 to 7 months",
      signOff: "Manager or owners",
      requirements: [
        "8+ confirmed leads a week in 9 of 12 weeks",
        "2 rookies through Quick Start",
        "2 recruits who stay 90 days",
        "Pass the Mentor's Trial: run a van 4 weeks at 56 a week",
      ],
      note: "This is your audition for mentor. Recruit every week: $250 on each of their first 10 sales.",
    },
  },
  {
    id: "cd-mentor",
    track: "cd",
    level: 3,
    levelLabel: "Level 3",
    title: "Customer Development Mentor",
    shortTitle: "CD Mentor",
    tagline: "You lead from the front and bring six reps up to your level.",
    reportsTo: "Customer development manager.",
    leads: "6 reps (your van)",
    expectation:
      "56 qualified, confirmed leads a week from your van — 7 reps, you included, at 8 each",
    kpis: [
      { value: "28+", label: "Sits a week", sub: "from your van's leads" },
      { value: "15%", label: "Max no-demo rate", sub: "leads that never get pitched" },
      { value: "6 of 6", label: "Seats filled", sub: "a full van every day" },
      { value: "$1.05M", label: "Net sales a month", sub: "from your van's leads" },
    ],
    energy:
      "Your van runs on your energy. Music on the drive, a win called out at every stop. Your van never sees you down.",
    responsibilities: [
      {
        title: "Lead from the front.",
        detail:
          "Hit your own 8 a week. Be the example: on time, in uniform, always positive. Shut down negativity.",
      },
      {
        title: "Drive the van and train every ride.",
        detail:
          "Right turf, full shift, the van clock. Role play on the way out, review the day on the way home.",
      },
      {
        title: "Coach at the door.",
        detail:
          "Show every rookie how to spot and explain the damage. Knock it yourself, then let them try and fix one step at a time.",
      },
      {
        title: "Run a real 1-on-1 every week.",
        detail:
          "Every rep gets a scorecard: numbers, goal, one thing to fix. Turn them in to your manager.",
      },
      {
        title: "Be a mentor, in and out of the office.",
        detail:
          "Always learning. Share the books, podcasts and videos that make you better. Bring the team up to your level.",
      },
      {
        title: "Always be recruiting.",
        detail: "Your team's friends, people you meet, anyone with fire. Find the next superstar.",
      },
      {
        title: "Own your van's numbers, by the book.",
        detail: "Coach every bad result to its cause. Write-ups with HR.",
      },
    ],
    pay: {
      headline: "A weekly salary, 2% on your own leads, and an override on your van's month.",
      tiers: [
        { value: "$1,450", label: "a week", sub: "salary: $72,500 a year" },
        { value: "2%", label: "commission", sub: "on sales from your own leads" },
        { value: "0.75%", label: "van override", sub: "van under $1.05M a month" },
        { value: "1–1.25%", label: "van override", sub: "1% at $1.05M · 1.25% at $1.26M+" },
      ],
      math: [
        "Van at $1.05M: $5,800 salary (4 weeks) + $10,500 override = $16,300 a month.",
        "At $1.26M: $5,800 + $15,750 = $21,550 a month. Plus your own commissions.",
      ],
      fine: "Commission pays the next payday after the 5-day window; the override pays the following month. A sale that doesn't go forward comes off your next check.",
    },
    governor: {
      intro: "If your van misses expectation — results on the floor move it faster:",
      steps: [
        "Month 1: Coach.",
        "Month 2: the Comeback Plan.",
        "Month 3: no results, you move back down.",
      ],
    },
    nextLevel: {
      title: "Customer Development Manager",
      pays: "$123K salary + office bonus",
      typicalTime: "10 to 13 months",
      signOff: "Manager or owners",
      requirements: [
        "Your van at 56 leads a week, 9 of 12 weeks in a quarter",
        "4 recruits in the quarter",
        "A team lead ready to take your van",
      ],
      note: "Always recruiting: $250 on each of their first 10 sales. Find the next superstar.",
    },
  },
  {
    id: "cd-manager",
    track: "cd",
    level: 4,
    levelLabel: "Level 4",
    title: "Customer Development Manager",
    shortTitle: "CD Manager",
    tagline: "You build the vans that keep every closer's calendar full.",
    reportsTo: "Shai.",
    leads: "3 vans",
    expectation: "168 qualified, confirmed leads a week from 3 vans",
    kpis: [
      { value: "3 of 3", label: "Vans at expectation", sub: "every van at 56 a week" },
      { value: "50%+", label: "Sit rate", sub: "leads that sit" },
      { value: "$3.15M", label: "Net sales a month", sub: "from your 3 vans' leads" },
      { value: "21 of 21", label: "Seats filled", sub: "every van full, every day" },
    ],
    energy:
      "Make the 10 a.m. meeting the best part of their day. Early, music on, wins shouted out. Same energy at 6 p.m. when the vans roll in.",
    responsibilities: [
      { title: "Keep all 3 vans full.", detail: "Recruit ahead of turnover. Run the class." },
      { title: "Develop your mentors.", detail: "Weekly 1-on-1s, the Mentor's Trial, a path up." },
      {
        title: "Plan the turf.",
        detail: "Assign every van's territory each week, by the numbers.",
      },
      { title: "Be in the field every week.", detail: "Knock with every van. Coach the mentors." },
      {
        title: "Fix the leak.",
        detail: "Trace one-legs, no-demos and lost deals to the rep. Retrain it.",
      },
      {
        title: "Own the numbers and the pay.",
        detail:
          "Approve points, sits and time fixes. Points come from sits and sales, never doors. Weekly report to Shai.",
      },
      {
        title: "Hold the standard, by the book.",
        detail: "Legal vans and permits, the 14-day call, HR write-ups.",
      },
    ],
    pay: {
      headline: "A salary, an office bonus on your 3 vans' month, and KPI bonuses.",
      tiers: [
        { value: "$123K", label: "salary a year", sub: "$2,460 weekly · $10,250 monthly" },
        {
          value: "$18,000",
          label: "office bonus at quota",
          sub: "$10,500 at 75% · $27,000 at 150%",
        },
        {
          value: "$3,600",
          label: "monthly KPIs",
          sub: "$1,800 at 672+ leads · $1,800 at 50%+ sit rate",
        },
        { value: "$31,850", label: "a month at quota", sub: "salary + bonus + KPIs" },
      ],
      math: [
        "Quota is $3.15M net sales a month — $1.05M a van.",
        "3 vans at 75% ($2.36M): $24,350. At quota: $31,850. At 150% ($4.73M): $40,850.",
      ],
      fine: "Salary over the 50 weeks we work; bonuses pay the following month, on net installed sales.",
    },
    governor: {
      steps: [
        "The office hits its leads: 672 a month across your 3 vans, 224 a van. Miss it: Coach.",
        "Month two: the Comeback Plan.",
        "Month three: you move back to mentor.",
      ],
    },
    nextLevel: {
      title: "Director of Customer Development",
      pays: "TBD",
      typicalTime: "13 to 25 months",
      signOff: "Owners",
      requirements: [
        "168 leads a week, 9 of 12 weeks",
        "A mentor ready to run your office",
        "Organized: reports in on time, every week",
        "A positive attitude and a hunger to grow",
      ],
      note: "Recruit leaders, not just reps. You set the ceiling for everyone under you.",
    },
  },
  {
    id: "cd-director",
    track: "cd",
    level: 5,
    levelLabel: "Level 5",
    title: "Director of Customer Development",
    shortTitle: "Director of CD",
    tagline: "You make sure every closer has a homeowner to sit with.",
    reportsTo: "Shai.",
    leads: "Customer development managers, 1 per office",
    expectation: "12 of 12 offices hit their lead plan, every week",
    kpis: [
      { value: "10%", label: "Max marketing cost", sub: "of net revenue" },
      { value: "60%", label: "Confirm rate", sub: "leads set that confirm and hit the Block" },
      { value: "50%+", label: "Company sit rate", sub: "every office, every channel" },
      { value: "1", label: "Manager on deck", sub: "ready for the next office" },
    ],
    energy: "Build a culture nobody wants to leave. Every van, every office, every day.",
    responsibilities: [
      {
        title: "Build the lead plan.",
        detail: "Each office's sales goal, worked back to leads by week.",
      },
      {
        title: "Open new markets.",
        detail: "A manager, vans and turf live before the closers arrive.",
      },
      {
        title: "Develop your managers.",
        detail: "Weekly 1-on-1s. Grow the next one before you need him.",
      },
      { title: "Grow beyond the door.", detail: "Referrals, reloads, yard signs and digital." },
      {
        title: "Own the brand.",
        detail: "Slicks, yard signs, job ads and the website. One look, every office.",
      },
      {
        title: "Run the recruiting engine.",
        detail: "Job ads and funnels that fill every rookie and sales class.",
      },
      {
        title: "Own the spend.",
        detail: "Every dollar tied to sits and sales. Cut what doesn't pay.",
      },
    ],
    pay: {
      headline: "Pay for this seat is to be decided by the owners before it opens.",
      tiers: [
        { value: "TBD", label: "salary", sub: "set by the owners" },
        { value: "TBD", label: "bonus", sub: "set by the owners" },
      ],
      fine: "Until this seat is hired, Shai holds it and the managers report to him.",
    },
    governor: {
      steps: [
        "Every office hits its lead plan, every week.",
        "Marketing cost stays under 10% of net revenue.",
        "A manager on deck for the next office, always.",
      ],
    },
  },

  // ─────────────────────────────── SALES TRACK ───────────────────────────────
  {
    id: "sales-rookie",
    track: "sales",
    level: 0,
    levelLabel: "The Starting Line",
    title: "Sales Rookie",
    shortTitle: "Sales Rookie",
    tagline: "Learn the one-call close beside the reps who do it best.",
    reportsTo: "Sales mentor. Runs leads side by side with a rep.",
    expectation: "$150K net in one month, and the rep seat is yours",
    kpis: [
      { value: "2 wks", label: "In training", sub: "class, role play and ride-alongs" },
      {
        value: "12 of 12",
        label: "Steps taught back",
        sub: "the Tidal Presentation, start to finish",
      },
      { value: "$150K", label: "Net sales in a month", sub: "half of every shared sale counts" },
    ],
    energy:
      "Be the first one in. Fifteen minutes early, notebook open, game face on. Hunger beats experience.",
    responsibilities: [
      {
        title: "Run every lead side by side.",
        detail: "Watch a rep, take a step, then take the table.",
      },
      {
        title: "Close out every lead with your rep.",
        detail: "Dispo form and every photo, before you leave.",
      },
      {
        title: "Learn the price tool and the paperwork.",
        detail: "Three options, monthly first, every form clean.",
      },
      {
        title: "Follow a real project, start to finish.",
        detail: "Visit the jobs, take the photos, learn every step.",
      },
      {
        title: "Study like it's your job.",
        detail: "The presentation, the damage, the books. Read every day.",
      },
      {
        title: "Role play, and never stop.",
        detail: "Every day, every step. Can't teach it back? You haven't learned it.",
      },
      {
        title: "Ask questions and stay positive.",
        detail: "Review every lead and your numbers with your mentor.",
      },
    ],
    pay: {
      headline: "While you learn: how you split.",
      tiers: [
        { value: "30%", label: "of the commission", sub: "running leads with a rep" },
        {
          value: "50/50",
          label: "with another rookie",
          sub: "either way, half the sale counts toward your $150K",
        },
      ],
      fine: "No deadline. Your first $150K month and the seat is yours: 50/50 with other reps, 100% when you run solo.",
    },
    governor: {
      steps: [
        "Two weeks in training, then the field until your first $150K month.",
        "Half of every shared sale counts toward your $150K.",
        "The seat is earned, not given.",
      ],
    },
    nextLevel: {
      title: "Sales Representative",
      pays: "6–8% of your month + half the overage",
      typicalTime: "No deadline — your first $150K month",
      signOff: "Sales mentor",
      requirements: ["$150K net in one month", "12 of 12 steps taught back"],
    },
  },
  {
    id: "sales-rep",
    track: "sales",
    level: 1,
    levelLabel: "Level 1",
    title: "Sales Representative",
    shortTitle: "Sales Rep",
    tagline: "You turn an inspection into a happy homeowner for life.",
    reportsTo: "Sales mentor.",
    expectation: "$200K a month, net",
    kpis: [
      { value: "50%+", label: "Pitch rate", sub: "pitched ÷ leads run" },
      { value: "33%+", label: "Close rate", sub: "sold ÷ pitched" },
      { value: "90%", label: "Financed deals", sub: "of everything you sell" },
      { value: "25%+", label: "Repeat & referral", sub: "reloads, self-gens and referrals" },
    ],
    energy:
      "Bring the energy into every house. Fifteen minutes early, music on the drive, game face at the door. Your energy walks in before you do.",
    responsibilities: [
      {
        title: "Run every lead you're given.",
        detail: "On time, the full presentation, every step, every time.",
      },
      {
        title: "Close out every lead before the next.",
        detail: "Dispo form filled in and every required photo uploaded.",
      },
      {
        title: "Get the paperwork right the first time.",
        detail: "Work orders, financing and contracts, clean and complete.",
      },
      {
        title: "Hold the homeowner's hand to the finish.",
        detail: "Job walks, check-ins and unscheduled visits.",
      },
      {
        title: "Build your 25% repeat & referral.",
        detail:
          "Reloads, self-gens and referrals. A review, photos and a testimonial on every job.",
      },
      {
        title: "Protect the price.",
        detail:
          "Sell at today's price. Bear trap before any drop, and Local Hero only for real local heroes.",
      },
      {
        title: "Show up to get better.",
        detail: "The Tuesday sales meeting, role plays and training.",
      },
    ],
    pay: {
      headline:
        "Commission on your month, plus half of everything you sell above the bottom price.",
      tiers: [
        { value: "6%", label: "under $200K", sub: "net sales in the month" },
        { value: "7%", label: "$200K to $300K", sub: "on your whole month" },
        { value: "8%", label: "$300K and up", sub: "on your whole month" },
        { value: "50%", label: "of the overage", sub: "everything above the bottom price" },
      ],
      math: [
        "$200K month (about 7 deals): $14,000 commission + $11,500 overage = $25,500.",
        "$300K month (about 10 deals): $24,000 + $17,200 = $41,200.",
        "$400K month (about 14 deals): $32,000 + $23,000 = $55,000.",
        "Every drop costs you half of what it gives away.",
      ],
      fine: "Paydays the 5th and 20th. 6% every payday on installed, funded jobs; your tier's extra 1–2% on the 20th; your half when the job is collected. Splits: 50/50 with a rep, 70% with a rookie, 100% solo. A sale that doesn't go forward comes off your next check.",
    },
    governor: {
      steps: [
        "Stay above the line: $50K a month. Month one under: Coach.",
        "Month two: the Comeback Plan.",
        "Month three: you lose the seat.",
      ],
    },
    nextLevel: {
      title: "Sales Mentor",
      pays: "8% + half the overage + team override",
      typicalTime: "7 to 10 months",
      signOff: "Sales manager or owners",
      requirements: [
        "$200K+ net in 5 of your last 6 months",
        "33%+ close rate and 90% financed",
        "1 recruit still here at 90 days",
        "Field-train a rookie to rep",
      ],
      note: "Recruit the closers you know. The Tuesday meeting is the floor, not the ceiling.",
    },
  },
  {
    id: "sales-mentor",
    track: "sales",
    level: 2,
    levelLabel: "Level 2",
    title: "Sales Mentor",
    shortTitle: "Sales Mentor",
    tagline: "You sell like a pro and build six more just like you.",
    reportsTo: "Sales manager.",
    leads: "6 reps",
    expectation: "$1.4M a month net, team of 7 (you included)",
    kpis: [
      { value: "$200K", label: "Your own sales", sub: "net, every month" },
      { value: "33%+", label: "Team close rate", sub: "sold ÷ pitched" },
      { value: "25%", label: "Repeat & referral", sub: "of team sales" },
      { value: "30%", label: "Advantage+", sub: "of team sales" },
    ],
    energy:
      "You set the temperature. First one in, music on, huddle loud. Your team's energy is a mirror of yours.",
    responsibilities: [
      {
        title: "Produce like a rep.",
        detail: "Run your own leads with your team and hit $200K net every month.",
      },
      {
        title: "Own your reps' day.",
        detail: "Daily plan, downtime, time-off requests and job visits.",
      },
      {
        title: "Train every day.",
        detail: "Morning huddle and role play, side by side in the field, and the supplementals.",
      },
      {
        title: "Run the rehashes.",
        detail: "Close them, then train the team on what you learn.",
      },
      {
        title: "Build the 25% repeat & referral.",
        detail: "A quarter of your team's sales from reloads, self-gens and referrals.",
      },
      {
        title: "Send in clean deals.",
        detail:
          "Contract and plot plan complete before the rep leaves the house. Advantage+ on every deal.",
      },
      {
        title: "Run your 1-on-1s and grow your backup.",
        detail:
          "A weekly scorecard with every rep, and one rep always ready to lead the next team.",
      },
    ],
    pay: {
      headline: "8% and half the overage on your own deals, plus an override on your team's month.",
      tiers: [
        { value: "8%", label: "your own deals", sub: "flat, every month, + 50% of your overage" },
        { value: "0.75%", label: "team override", sub: "team under $1.4M" },
        { value: "1%", label: "team override", sub: "$1.4M to $2.1M — the expectation" },
        { value: "1.25%", label: "team override", sub: "$2.1M and up" },
      ],
      math: [
        "Team at $1.4M, you at $200K: about $41,500 a month.",
        "Team at $2.1M, you at $300K: about $67,450 a month.",
        "Hit $1.4M and the whole month pays 1%. Cross $2.1M and it pays 1.25%.",
      ],
      fine: "Your splits pay like a rep's: 50/50 with a rep, 70% with a rookie. The override pays on the 20th for last month's installs.",
    },
    governor: {
      steps: [
        "Produce like a rep: your own $200K a month. Lead from the front.",
        "Your team hits $1.4M. Month one under: Coach. Month two: the Comeback Plan.",
        "Month three: back to rep, at rep pay. Your seats stay full: 6 of 6.",
      ],
    },
    nextLevel: {
      title: "Sales Manager",
      pays: "$123K salary + office bonus",
      typicalTime: "10 to 13 months",
      signOff: "Owners",
      requirements: [
        "Your team at $1.4M in 9 of your last 12 months",
        "A rep ready to take your team",
        "4 recruits still here at 90 days",
        "Your own $200K a month",
      ],
      note: "Recruit every week. You teach what you practice.",
    },
  },
  {
    id: "sales-manager",
    track: "sales",
    level: 3,
    levelLabel: "Level 3",
    title: "Sales Manager",
    shortTitle: "Sales Manager",
    tagline: "You run the office so your mentors can win in the field.",
    reportsTo: "Tyler, weekly.",
    leads: "3 mentors, 18 reps · San Diego + Orange County",
    expectation: "$4.2M a month net from your office",
    kpis: [
      { value: "3 of 3", label: "Teams at expectation", sub: "every team at $1.4M net" },
      { value: "33%+", label: "Close rate", sub: "office, at a 50%+ pitch rate" },
      { value: "$28K+", label: "Average ticket", sub: "office, net, every deal" },
      { value: "18 of 18", label: "Seats filled", sub: "the right people, every seat" },
    ],
    energy:
      "Run the office like game day. Tuesday starts early and ends fired up. When reps walk in, they should feel it.",
    responsibilities: [
      {
        title: "Own the block.",
        detail: "Every lead covered, pushed and called. Meet weekly with the CD manager.",
      },
      {
        title: "Give every no-sale a second shot.",
        detail: "Work with inside sales so every rehash gets set for your mentors.",
      },
      {
        title: "Recruit the superstars.",
        detail: "Run the interviews and keep a pipeline so every open seat fills fast.",
      },
      {
        title: "Train the office.",
        detail: "Tuesday sales meeting, rookie classes, paperwork training, supplementals.",
      },
      {
        title: "Clean contracts in.",
        detail: "Audit every contract and plot plan. Weekly with production.",
      },
      {
        title: "Protect the price and the license.",
        detail: "Price held by team. Every rep registered, every contract compliant.",
      },
      {
        title: "Lead through your mentors.",
        detail: "Weekly 1-on-1s. A backup on every team.",
      },
    ],
    pay: {
      headline:
        "A salary, plus a bonus every month on your office's sales, close rate and average ticket.",
      tiers: [
        { value: "$123K", label: "salary a year", sub: "$2,460 weekly · $10,250 monthly" },
        {
          value: "$33,000",
          label: "office bonus at quota",
          sub: "$20,100 at 75% · $49,500 at 150%",
        },
        { value: "$7,000", label: "KPI bonuses", sub: "$3,500 close 33%+ · $3,500 ticket $28K+" },
        { value: "$50,250", label: "a month at quota", sub: "salary + bonus + KPIs" },
      ],
      math: [
        "3 teams at 75% ($3.15M): $37,350. At quota ($4.2M): $50,250. At 150% ($6.3M): $66,750.",
        "Each team you add raises the tiers by $6,700, $11,000 and $16,500; a new team joins your quota after 60 days.",
      ],
      fine: "Quota is $1.4M net a team, scored together. Salary over the 50 weeks we work; bonuses pay next month, on net installed sales.",
    },
    governor: {
      steps: [
        "Your office hits $4.2M. Month one under: Coach.",
        "Month two: the Comeback Plan.",
        "Month three: back to mentor.",
      ],
    },
    nextLevel: {
      title: "Sales Director",
      pays: "TBD",
      typicalTime: "13 to 25 months",
      signOff: "Owners",
      requirements: [
        "Your office at $4.2M in 9 of your last 12 months",
        "A mentor ready to run your office",
        "Every seat full, a backup on every team",
        "Reports to the owners on time, every week",
      ],
      note: "Recruit leaders, not just reps. You set the ceiling.",
    },
  },
  {
    id: "sales-director",
    track: "sales",
    level: 4,
    levelLabel: "Level 4",
    title: "Sales Director",
    shortTitle: "Sales Director",
    tagline: "You copy the blueprint into every new market.",
    reportsTo: "Owners.",
    leads: "Office sales managers",
    expectation: "$4.2M a month net from every office you run",
    kpis: [
      { value: "All", label: "Offices at expectation", sub: "every office at $4.2M net" },
      { value: "20%+", label: "Company net profit", sub: "we win or lose together" },
      { value: "1", label: "Ready-now leader", sub: "in every office" },
      { value: "On time", label: "New office launches", sub: "built on the blueprint" },
    ],
    energy:
      "Be the standard every office copies. When you walk in, the energy goes up. Every office, every visit.",
    responsibilities: [
      {
        title: "Hire and develop your managers.",
        detail: "Weekly 1-on-1s and a plan for each one.",
      },
      {
        title: "Open new offices on the blueprint.",
        detail: "Same seats, same process, same standard.",
      },
      { title: "Review every office monthly.", detail: "Against its numbers, not its excuses." },
      {
        title: "Keep The Tidal Way the same everywhere.",
        detail: "One process, one script, one standard.",
      },
      { title: "Build the bench.", detail: "A leader ready for every office we open next." },
      {
        title: "Win together with ops and finance.",
        detail: "Hold your counterparts accountable so growth never breaks the install.",
      },
      {
        title: "Carry the culture.",
        detail: "Report to the owners and set the tone in every office.",
      },
    ],
    pay: {
      headline: "Pay for this seat is to be decided. The owners will set it before the seat opens.",
      tiers: [
        { value: "TBD", label: "salary", sub: "to be decided" },
        { value: "TBD", label: "bonus", sub: "to be decided" },
        { value: "20%+", label: "company net profit", sub: "the goal you share with the owners" },
      ],
      fine: "The blueprint, per office: $4.2M a month, 3 teams of 7, 3 vans of 7, 1 ready-now leader.",
    },
    governor: {
      steps: [
        "Every office hits $4.2M. Month one under: Coach. Month two: the Comeback Plan. Month three: back to manager.",
        "The company clears 20% net. Growth that breaks the install isn't growth.",
        "A ready-now leader in every office. The next office opens on your bench.",
      ],
    },
    nextLevel: {
      title: "VP of Sales",
      pays: "TBD",
      typicalTime: "Set by the owners",
      signOff: "Owners",
      requirements: [
        "Every office at $4.2M in 9 of the last 12 months",
        "A director ready to take your offices",
        "New offices opened on time, on the blueprint",
      ],
    },
  },
];

export const CD_CARDS = ROLE_CARDS.filter((c) => c.track === "cd");
export const SALES_CARDS = ROLE_CARDS.filter((c) => c.track === "sales");

/** The motto that closes every card in the deck. */
export const ROLE_CARDS_MOTTO = "Today is the smallest we'll ever be.";
